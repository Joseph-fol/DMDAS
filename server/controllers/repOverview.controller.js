const User = require('../models/user.model')
const Manual = require('../models/manual.model')
const Transaction = require('../models/transaction.model')
const Withdrawal = require('../models/withdrawal.model')
const crypto = require('crypto')
const { getRepTier } = require('../util/tier')
const { squadRequest } = require('../services/squadApi.service')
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
    .filter(withdrawal => withdrawal.status !== 'Failed')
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
    isVerified: Boolean(account.accountNumber)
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
  subtitle: `${transaction.courseCode} · ${
    transaction.student?.fullName || transaction.matricNumber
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
    if (!/^\d{10}$/.test(accountNumber) || !/^\d{6}$/.test(bankCode)) {
      return res
        .status(400)
        .json({
          message:
            'Configure a valid 10-digit account number and 6-digit bank code before withdrawing.'
        })
    }

    const accountLookup = await squadRequest('/payout/account/lookup', {
      method: 'POST',
      body: {
        bank_code: bankCode,
        account_number: accountNumber
      }
    })
    
    const verifiedAccountName = String(accountLookup.data?.account_name || '').trim()
    if (!verifiedAccountName) {
      return res.status(422).json({
        message: 'Squad could not verify the representative bank account.'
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
      transferData = await squadRequest('/payout/transfer', {
        method: 'POST',
        body: {
          transaction_reference: withdrawal.reference,
          amount: amountInKobo,
          bank_code: bankCode,
          account_number: accountNumber,
          account_name: verifiedAccountName,
          currency_id: 'NGN',
          remark: 'DMDAS Rep Payout'
        }
      })
    } catch (transferError) {
      if (Number(transferError.statusCode) === 424) {
        try {
          transferData = await squadRequest('/payout/requery', {
            method: 'POST',
            body: { transaction_reference: withdrawal.reference }
          })
        } catch (requeryError) {
          if (Number(requeryError.statusCode) === 404) {
            await refundWithdrawal()
            throw transferError
          }
          await invalidateRepPortal(repId)
          return res.status(202).json({
            reference: withdrawal.reference,
            status: 'Pending',
            message: 'Squad is still confirming this transfer. Your balance remains reserved.'
          })
        }
      } else {
        await refundWithdrawal()
        throw transferError
      }
    }

    const transferResult = transferData.data || {}
    const transferStatus = String(transferResult.transaction_status || '').toLowerCase()
    const responseDescription = String(
      transferResult.response_description || ''
    ).toLowerCase()
    const responseCode = String(transferResult.response_code || '')
    const transferFailed =
      transferResult.success === false ||
      ['failed', 'reversed', 'declined'].includes(transferStatus) ||
      responseDescription.includes('failed') ||
      responseDescription.includes('reversed') ||
      Boolean(responseCode && responseCode !== '000')

    if (transferFailed) {
      await refundWithdrawal()
      return res.status(502).json({
        message: 'Squad could not complete the transfer. The withdrawal amount has been refunded.'
      })
    }

    const transferCompleted =
      ['success', 'completed', 'approved'].includes(transferStatus) ||
      responseCode === '000' ||
      responseDescription.includes('approved or completed successfully') ||
      responseDescription.includes('transaction success')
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
    const statusFilter = String(req.query.status || 'all').trim().toLowerCase()
    const manuals = await repManualIds(repId)

    if (manualFilter) {
      const owned = manuals.find(manual => String(manual._id) === manualFilter)
      if (!owned) {
        return res.status(404).json({ message: 'Manual not found for this representative.' })
      }
    }

    if (!['all', 'issued', 'claimed', 'unclaimed'].includes(statusFilter)) {
      return res.status(400).json({ message: 'Invalid export status filter.' })
    }

    const manualIds = manualFilter
      ? [manualFilter]
      : manuals.map(manual => manual._id)

    const query = {
      manual: { $in: manualIds },
      status: { $in: ['SUCCESS', 'PAID'] }
    }
    if (statusFilter === 'issued') query.keycode = { $exists: true, $ne: '' }
    if (statusFilter === 'claimed') query.dispatchStatus = 'CLAIMED'
    if (statusFilter === 'unclaimed') query.dispatchStatus = 'UNCLAIMED'

    const filename = `dmdas-students-${manualFilter || 'all'}-${new Date().toISOString().slice(0, 10)}.csv`
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')

    res.write([
      'Student Name',
      'Matric Number',
      'Department',
      'Level',
      'Manual Code',
      'Manual Title',
      'Payment Reference',
      'Keycode',
      'Payment Status',
      'Claim Status',
      'Purchased At',
      'Collected At'
    ].map(csvValue).join(',') + '\r\n')

    await Transaction.find(query)
      .sort({ paymentDate: -1, createdAt: -1 })
      .select('student matricNumber manual courseCode reference transactionRef keycode dispatchStatus status paymentDate date collectedAt createdAt')
      .populate('student', 'fullName matricNumber department level')
      .populate('manual', 'courseCode courseTitle')
      .lean()
      .cursor({ batchSize: 500 })
      .eachAsync(transaction => {
        const row = [
          transaction.student?.fullName || '',
          transaction.matricNumber || transaction.student?.matricNumber || '',
          transaction.student?.department || '',
          transaction.student?.level || '',
          transaction.courseCode || transaction.manual?.courseCode || '',
          transaction.manual?.courseTitle || '',
          transaction.transactionRef || transaction.reference || '',
          transaction.keycode || '',
          ['SUCCESS', 'PAID'].includes(transaction.status) ? 'Paid' : transaction.status || '',
          transaction.dispatchStatus === 'CLAIMED' ? 'Claimed' : 'Issued',
          transaction.paymentDate || transaction.createdAt || transaction.date || '',
          transaction.collectedAt || ''
        ]
        res.write(row.map(csvValue).join(',') + '\r\n')
      }, { batchSize: 500 })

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
