const User = require('../models/user.model')
const Manual = require('../models/manual.model')
const Transaction = require('../models/transaction.model')
const mongoose = require('mongoose')
const Withdrawal = require('../models/withdrawal.model')
const crypto = require('crypto')
const { getRepTier } = require('../util/tier')
const {
  lookupBankAccount,
  initiateBankTransfer
} = require('../services/interswitchApi.service')
const {
  getJson,
  setJson,
  getRepPortalVersion,
  invalidateRepPortal,
  acquireKeyLock,
  deleteKey
} = require('../util/redis')

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const REP_CACHE_TTL_SECONDS = 30

const cachedRepResponse = async (repId, name, load) => {
  const version = await getRepPortalVersion(repId)
  const key = `rep:portal:${repId}:${name}:${version}`
  const cached = await getJson(key)
  if (cached !== null) return cached

  const response = await load()
  await setJson(key, response, REP_CACHE_TTL_SECONDS)
  return response
}

const repManualIds = async repId => {
  const manuals = await Manual.find({ addedBy: repId })
    .select('_id courseCode courseTitle printedStock claimedCount')
    .lean()
  return manuals
}

const repTransactions = async repId => {
  return cachedRepResponse(repId, 'transactions', async () => {
    const manuals = await repManualIds(repId)
    const ids = manuals.map(manual => manual._id)
    const transactions = await Transaction.find({
      manual: { $in: ids },
      status: { $in: ['SUCCESS', 'PAID'] }
    })
      .sort({ paymentDate: -1, createdAt: -1 })
      .populate('student', 'fullName matricNumber department level')
      .populate('manual', 'courseCode courseTitle printedStock claimedCount')
      .lean()
    return { manuals, transactions }
  })
}

const getWithdrawals = async repId => {
  return Withdrawal.find({ representative: repId })
    .sort({ createdAt: -1 })
    .lean()
}

const getFinancialSummary = (transactions, withdrawals, tier = getRepTier()) => {
  const grossSales = transactions.reduce(
    (total, transaction) => total + Number(transaction.amount || 0),
    0
  )
  const feeRate = tier.isFree ? 0 : Number(tier.feePercentage || 0)
  const systemDeduction = grossSales * (feeRate / 100)
  const totalWithdrawn = withdrawals
    .filter(withdrawal => !['Failed', 'failed'].includes(withdrawal.status))
    .reduce((total, withdrawal) => total + Number(withdrawal.amount || 0), 0)

  return {
    grossSales,
    systemDeduction: Number(systemDeduction.toFixed(2)),
    systemDeductionRate: feeRate,
    totalWithdrawn,
    availableBalance: Math.max(
      0,
      grossSales - systemDeduction - totalWithdrawn
    )
  }
}

const settlementAccount = user => {
  const account = user.settlementAccount || {}
  return {
    accountName: account.accountName || 'Not configured',
    bankName: account.bankName || 'Not configured',
    accountNumber: account.accountNumber || '',
    bankCode: account.bankCode || undefined,
    isVerified: Boolean(account.isVerified && account.accountNumber)
  }
}

const activityFromTransaction = transaction => ({
  id: String(transaction._id),
  type:
    transaction.dispatchStatus === 'CLAIMED'
      ? 'manual_collected'
      : 'payment_confirmed',
  title:
    transaction.dispatchStatus === 'CLAIMED'
      ? 'Manual collected'
      : 'Payment confirmed',
  subtitle: `${transaction.courseCode} · ${transaction.student?.fullName || transaction.matricNumber
    }`,
  timestamp: new Date(
    transaction.paymentDate || transaction.createdAt
  ).toLocaleString('en-NG'),
  color: transaction.dispatchStatus === 'CLAIMED' ? 'purple' : 'green'
})


const dashboard = async (req, res) => {
  try {
    const response = await cachedRepResponse(
      req.user._id,
      'dashboard',
      async () => {
        const { manuals, transactions } = await repTransactions(req.user._id)
        const withdrawals = await getWithdrawals(req.user._id)
        const financials = getFinancialSummary(transactions, withdrawals, getRepTier())
        const today = new Date()
        const confirmedToday = transactions.filter(transaction => {
          const date = new Date(transaction.paymentDate || transaction.createdAt)
          return date.toDateString() === today.toDateString()
        }).length
        const unclaimed = transactions.filter(
          transaction => transaction.dispatchStatus !== 'CLAIMED'
        ).length
        const weeklyConfirmations = Array.from({ length: 7 }, (_, index) => {
          const date = new Date()
          date.setDate(date.getDate() - (6 - index))
          return {
            day: DAYS[date.getDay()],
            count: transactions.filter(transaction => {
              const transactionDate = new Date(
                transaction.paymentDate || transaction.createdAt
              )
              return transactionDate.toDateString() === date.toDateString()
            }).length
          }
        })

        return {
          ...financials,
          subscriptionTier: getRepTier(),
          settlementAccount: settlementAccount(req.user),
          confirmedToday,
          keycodesIssued: transactions.length,
          awaitingPickup: unclaimed,
          manualsDistributed: transactions.filter(
            transaction => transaction.dispatchStatus === 'CLAIMED'
          ).length,
          weeklyConfirmations,
          recentActivity: transactions.slice(0, 5).map(activityFromTransaction),
          distributionProgress: manuals.map(manual => {
            const total = Number(manual.printedStock || 0)
            const distributed = Number(manual.claimedCount || 0)
            return {
              courseCode: manual.courseCode,
              courseTitle: manual.courseTitle,
              distributed,
              total,
              percentage: total
                ? Math.min(100, Math.round((distributed / total) * 100))
                : 0
            }
          })
        }
      }
    )
    return res.json(response)
  } catch (error) {
    console.error('Error loading representative dashboard:', error)
    return res
      .status(500)
      .json({ message: 'Unable to load representative dashboard.' })
  }
}

const students = async (req, res) => {
  try {
    const search = String(req.query.search || '')
      .trim()
      .toLowerCase()
    const data = await cachedRepResponse(req.user._id, 'students', async () => {
      const { manuals } = await repTransactions(req.user._id)
      const manualIds = manuals.map(manual => manual._id)
      const transactions = await Transaction.find({
        manual: { $in: manualIds },
        status: { $in: ['SUCCESS', 'PAID'] }
      })
        .select('student keycode dispatchStatus')
        .lean()

      const studentIds = [
        ...new Set(transactions.map(transaction => String(transaction.student)))
      ]
      const users = await User.find({ _id: { $in: studentIds }, role: 'student' })
        .select('fullName matricNumber department level updatedAt')
        .lean()

      return users.map(student => {
        const records = transactions.filter(
          transaction => String(transaction.student) === String(student._id)
        )
        return {
          id: String(student._id),
          name: student.fullName,
          matric: student.matricNumber,
          department: student.department,
          level: student.level,
          manualsCount: records.length,
          keycodesCount: records.filter(record => record.keycode).length,
          status: 'Active'
        }
      })
    })

    return res.json(data.filter(
      student =>
        !search ||
        [student.name, student.matric, student.department].some(value =>
          value.toLowerCase().includes(search)
        )
    ))
  } catch (error) {
    console.error('Error loading representative students:', error)
    return res.status(500).json({ message: 'Unable to load students.' })
  }
}

const settlement = async (req, res) => {
  try {
    const response = await cachedRepResponse(req.user._id, 'settlement', async () => {
      const { transactions } = await repTransactions(req.user._id)
      const withdrawals = await getWithdrawals(req.user._id)
      const financials = getFinancialSummary(transactions, withdrawals, getRepTier())

      const transactionRows = transactions.map(transaction => ({
        id: String(transaction._id),
        transactionRef: transaction.transactionRef || transaction.reference,
        studentName: transaction.student?.fullName || '',
        matric: transaction.matricNumber,
        courseCode: transaction.courseCode,
        courseTitle: transaction.manual?.courseTitle || '',
        amount: transaction.amount,
        date: transaction.paymentDate || transaction.createdAt,
        keycode: transaction.keycode
      }))
      return {
        ...financials,
        subscriptionTier: getRepTier(),
        totalTransactions: transactions.length,
        settlementAccount: settlementAccount(req.user),
        withdrawalHistory: withdrawals.map(withdrawal => ({
          id: String(withdrawal._id),
          reference: withdrawal.reference,
          bankName: withdrawal.bankName,
          accountNumber: withdrawal.accountNumber,
          accountName: withdrawal.accountName,
          amount: withdrawal.amount,
          dateTime: withdrawal.createdAt,
          status: withdrawal.status
        })),
        transactions: transactionRows
      }
    })
    return res.json(response)
  } catch (error) {
    console.error('Error loading representative settlement:', error)
    return res
      .status(500)
      .json({ message: 'Unable to load settlement details.' })
  }
}

const withdraw = async (req, res) => {
  const requestedAmount = Number(req.body.amount)
  const amountInKobo = Math.round(requestedAmount * 100)
  if (
    !Number.isFinite(requestedAmount) ||
    requestedAmount <= 0 ||
    !Number.isSafeInteger(amountInKobo) ||
    amountInKobo <= 0
  ) {
    return res
      .status(400)
      .json({ message: 'A valid positive withdrawal amount is required.' })
  }

  const amount = amountInKobo / 100
  const repId = req.user._id
  let withdrawalLockToken

  try {
    const account = req.user.settlementAccount || {}
    const accountNumber = String(account.accountNumber || '').replace(/\D/g, '')
    const bankCode = String(account.bankCode || '').trim()
    if (!/^\d{10}$/.test(accountNumber) || !/^\d{3,6}$/.test(bankCode)) {
      return res
        .status(400)
        .json({
          message:
            'Configure a valid 10-digit account number and bank code before withdrawing.'
        })
    }

    const accountLookup = await lookupBankAccount({ accountNumber, bankCode })
    const verifiedAccountName = String(accountLookup.accountName || '').trim()
    if (!verifiedAccountName) {
      return res.status(422).json({
        message: 'Interswitch could not verify the representative bank account.'
      })
    }

    withdrawalLockToken = crypto.randomBytes(16).toString('hex')
    const now = new Date()
    const lockedUser = await User.findOneAndUpdate(
      {
        _id: repId,
        $or: [
          { withdrawalLockExpiresAt: { $exists: false } },
          { withdrawalLockExpiresAt: null },
          { withdrawalLockExpiresAt: { $lte: now } }
        ]
      },
      {
        $set: {
          withdrawalLockToken,
          withdrawalLockExpiresAt: new Date(now.getTime() + 30000)
        }
      },
      { new: true }
    )
    if (!lockedUser) {
      return res.status(409).json({
        message: 'Another withdrawal is being processed. Please try again shortly.'
      })
    }

    let withdrawal
    try {
      const manuals = await repManualIds(repId)
      const transactions = await Transaction.find({
        manual: { $in: manuals.map(manual => manual._id) },
        status: { $in: ['SUCCESS', 'PAID'] }
      }).lean()

      const withdrawals = await getWithdrawals(repId)
      const { availableBalance } = getFinancialSummary(
        transactions,
        withdrawals,
        getRepTier()
      )

      if (amount > availableBalance) {
        return res
          .status(400)
          .json({ message: 'Withdrawal amount exceeds your available balance.' })
      }

      withdrawal = await Withdrawal.create({
        representative: repId,
        reference: `DMDAS_WD_${crypto.randomBytes(12).toString('hex').toUpperCase()}`,
        amount,
        bankName: account.bankName || verifiedAccountName,
        accountNumber,
        accountName: verifiedAccountName,
        status: 'Pending'
      })
    } finally {
      await User.updateOne(
        { _id: repId, withdrawalLockToken },
        {
          $unset: {
            withdrawalLockToken: 1,
            withdrawalLockExpiresAt: 1
          }
        }
      ).catch(error => {
        console.error('Unable to release representative withdrawal lock:', error)
      })
      withdrawalLockToken = null
    }

    //Retries logic
    const refundWithdrawal = async () => {
      const refundedWithdrawal = await Withdrawal.findOneAndUpdate(
        {
          _id: withdrawal._id,
          representative: repId,
          status: 'Pending'
        },
        { $set: { status: 'Failed' } },
        { new: true }
      )
      if (!refundedWithdrawal) {
        throw new Error('Pending withdrawal reservation could not be refunded.')
      }
      await invalidateRepPortal(repId)
    }

    let transferData
    try {
      transferData = await initiateBankTransfer({
        transactionReference: withdrawal.reference,
        amountInKobo,
        accountNumber,
        bankCode,
        narration: 'DMDAS Rep Payout'
      })
    } catch (transferError) {
      await refundWithdrawal()
      throw transferError
    }

    const transferResult = transferData.data || transferData || {}
    const transferStatus = String(
      transferResult.status || transferResult.transactionStatus || ''
    ).toLowerCase()
    const responseDescription = String(
      transferResult.responseDescription ||
      transferResult.message ||
      transferResult.description ||
      ''
    ).toLowerCase()
    const responseCode = String(transferResult.responseCode || '')
    const transferFailed =
      transferData.success === false ||
      transferResult.success === false ||
      ['failed', 'reversed', 'declined', 'rejected'].includes(transferStatus) ||
      responseDescription.includes('failed') ||
      responseDescription.includes('reversed') ||
      Boolean(responseCode && !['00', '000', '09'].includes(responseCode))

    if (transferFailed) {
      await refundWithdrawal()
      return res.status(502).json({
        message: 'Squad could not complete the transfer. The withdrawal amount has been refunded.'
      })
    }

    const transferCompleted =
      ['success', 'successful', 'completed', 'approved'].includes(transferStatus) ||
      ['00', '000'].includes(responseCode) ||
      responseDescription.includes('approved') ||
      responseDescription.includes('success')
      
    const updatedWithdrawal = await Withdrawal.findByIdAndUpdate(withdrawal._id, {
      $set: {
        status: transferCompleted ? 'Completed' : 'Pending'
      }
    }, { new: true })
    if (!updatedWithdrawal) {
      throw new Error('Squad accepted the payout, but its withdrawal record could not be updated.')
    }
    await invalidateRepPortal(repId)

    return res.status(updatedWithdrawal.status === 'Pending' ? 202 : 201).json({
      id: String(withdrawal._id),
      reference: withdrawal.reference,
      bankName: withdrawal.bankName,
      accountNumber: withdrawal.accountNumber,
      accountName: withdrawal.accountName,
      amount: withdrawal.amount,
      dateTime: withdrawal.createdAt,
      status: updatedWithdrawal.status
    })
  } catch (error) {
    console.error('Error creating representative withdrawal:', error)
    return res
      .status(error.statusCode || 500)
      .json({ message: error.message || 'Unable to create withdrawal request.' })
  } finally {
    if (withdrawalLockToken) {
      await User.updateOne(
        { _id: repId, withdrawalLockToken },
        {
          $unset: {
            withdrawalLockToken: 1,
            withdrawalLockExpiresAt: 1
          }
        }
      ).catch(error => {
        console.error('Unable to release representative withdrawal lock:', error)
      })
    }
  }
}

const reports = async (req, res) => {
  const response = await cachedRepResponse(req.user._id, 'reports', () =>
    dashboardData(req)
  )
  return res.json({
    grossSales: response.grossSales,
    deductions: response.systemDeduction,
    deductionRate: response.systemDeductionRate,
    withdrawn: response.totalWithdrawn,
    available: response.availableBalance,
    manualPerformance: response.distributionProgress.map(item => ({
      courseCode: item.courseCode,
      courseTitle: item.courseTitle,
      percentage: item.percentage
    }))
  })
}

const dashboardData = async req => {
  const { manuals, transactions } = await repTransactions(req.user._id)
  const withdrawals = await getWithdrawals(req.user._id)
  const financials = getFinancialSummary(transactions, withdrawals, getRepTier())
  return {
    ...financials,
    distributionProgress: manuals.map(manual => ({
      courseCode: manual.courseCode,
      courseTitle: manual.courseTitle,
      percentage: manual.printedStock
        ? Math.min(
          100,
          Math.round((manual.claimedCount / manual.printedStock) * 100)
        )
        : 0
    }))
  }
}

const history = async (req, res) => {
  const { transactions } = await repTransactions(req.user._id)
  return res.json(transactions.map(activityFromTransaction))
}

const messages = async (req, res) => {
  if (req.method === 'GET') return res.json([])
  return res.status(501).json({ message: 'Messaging is not available yet.' })
}

const csvValue = value => {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

const filenamePart = value =>
  String(value || '')
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'course'

const writeCsvRow = async (res, values) => {
  if (res.write(`${values.map(csvValue).join(',')}\r\n`)) return

  await new Promise((resolve, reject) => {
    const cleanup = () => {
      res.removeListener('drain', onDrain)
      res.removeListener('error', onError)
      res.removeListener('close', onClose)
    }
    const onDrain = () => {
      cleanup()
      resolve()
    }
    const onError = error => {
      cleanup()
      reject(error)
    }
    const onClose = () => {
      cleanup()
      reject(new Error('CSV download connection closed before it finished'))
    }

    res.once('drain', onDrain)
    res.once('error', onError)
    res.once('close', onClose)
  })
}

const exportStudentsCsv = async (req, res) => {
  const repId = String(req.user._id)
  const lockKey = `rep:student-export:lock:${repId}`
  const lockAcquired = await acquireKeyLock(lockKey, 900)

  if (!lockAcquired) {
    return res.status(429).json({
      message: 'A student export is already being generated. Please wait a moment.'
    })
  }

  try {
    const manualFilter = String(req.query.manualId || '').trim()
    const manuals = await repManualIds(repId)

    if (manualFilter) {
      if (!/^[a-f\d]{24}$/i.test(manualFilter) || !mongoose.isValidObjectId(manualFilter)) {
        return res.status(400).json({ message: 'Invalid manual ID.' })
      }
    }

    const selectedManual = manualFilter
      ? manuals.find(manual => String(manual._id).toLowerCase() === manualFilter.toLowerCase())
      : null
    if (manualFilter && !selectedManual) {
      return res.status(404).json({ message: 'Manual not found for this representative.' })
    }

    const manualIds = manuals.map(manual => manual._id)
    const query = {
      manual: selectedManual
        ? selectedManual._id
        : { $in: manualIds },
      paymentStatus: 'paid'
    }

    const paidStudentCount = await Transaction.countDocuments(query)
    if (paidStudentCount === 0) {
      return res.status(404).json({
        message: selectedManual
          ? `No paid students found for ${selectedManual.courseCode}.`
          : 'No paid students found for your manuals.'
      })
    }

    const now = new Date()
    const date = now.toISOString().slice(0, 10)
    const time = now.toISOString().slice(11, 23).replace(/[-:T.]/g, '')
    const filename = selectedManual
      ? `${filenamePart(selectedManual.courseCode)}-${filenamePart(selectedManual.courseTitle)}-paid-students-${date}-${time}.csv`
      : `all-my-courses-paid-students-${date}-${time}.csv`
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')

    await writeCsvRow(res, [
      'Student Name',
      'Matric Number',
      'Department',
      'Level',
      'Course Code',
      'Course Title',
      'Payment Reference',
      'Keycode',
      'Payment Status',
      'Claim Status',
      'Purchased At',
      'Collected At'
    ])

    await Transaction.find(query)
      .sort({ paymentDate: -1, createdAt: -1 })
      .select('student matricNumber manual courseCode reference transactionRef keycode dispatchStatus paymentStatus paymentDate date collectedAt createdAt')
      .populate('student', 'fullName matricNumber department level')
      .populate('manual', 'courseCode courseTitle')
      .lean()
      .cursor({ batchSize: 500 })
      .eachAsync(async transaction => {
        const row = [
          transaction.student?.fullName || '',
          transaction.matricNumber || transaction.student?.matricNumber || '',
          transaction.student?.department || '',
          transaction.student?.level || '',
          transaction.courseCode || transaction.manual?.courseCode || '',
          transaction.manual?.courseTitle || '',
          transaction.transactionRef || transaction.reference || '',
          transaction.keycode || '',
          'Paid',
          transaction.dispatchStatus === 'CLAIMED' ? 'Claimed' : 'Issued',
          transaction.paymentDate || transaction.createdAt || transaction.date || '',
          transaction.collectedAt || ''
        ]
        await writeCsvRow(res, row)
      })

    res.end()
  } catch (error) {
    console.error('Error exporting representative students:', error)
    if (!res.headersSent) {
      return res.status(500).json({ message: 'Unable to export student records.' })
    }
    res.destroy(error)
  } finally {
    await deleteKey(lockKey)
  }
}

module.exports = {
  dashboard,
  students,
  exportStudentsCsv,
  settlement,
  reports,
  history,
  messages,
  withdraw
}
