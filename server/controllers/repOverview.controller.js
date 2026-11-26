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
  const amount = Number(req.body.amount)
  if (!Number.isFinite(amount) || amount <= 0) {
    return res
      .status(400)
      .json({ message: 'A valid positive withdrawal amount is required.' })
  }

  try {
    const { transactions } = await repTransactions(req.user._id)
    const withdrawals = await getWithdrawals(req.user._id)
    const { availableBalance } = getFinancialSummary(transactions, withdrawals, getRepTier())

    const account = req.user.settlementAccount || {}
    if (!account.accountNumber || !account.bankName || !account.accountName) {
      return res
        .status(400)
        .json({
          message:
            'Configure and verify a settlement account before withdrawing.'
        })
    }

    if (amount > availableBalance) {
      return res
        .status(400)
        .json({ message: 'Withdrawal amount exceeds your available balance.' })
    }

    const squadMerchantId =
      process.env.SQUAD_MERCHANT_ID ||
      transactions
        .map(transaction =>
          transaction.gatewayResponse?.Body?.merchant_id ||
          transaction.gatewayResponse?.data?.merchant_id
        )
        .find(Boolean)
    if (!squadMerchantId) {
      return res.status(503).json({
        message: 'Squad merchant ID is required to initiate a representative withdrawal.'
      })
    }

    const withdrawal = await Withdrawal.create({
      representative: req.user._id,
      reference: `${squadMerchantId}_DMDASWD${crypto.randomBytes(8).toString('hex').toUpperCase()}`,
      amount,
      bankName: account.bankName,
      accountNumber: account.accountNumber,
      accountName: account.accountName,
      status: 'Pending'
    })

    if (!account.bankCode) {
      await Withdrawal.findByIdAndUpdate(withdrawal._id, {
        $set: { status: 'Failed' }
      })
      await invalidateRepPortal(req.user._id)
      return res
        .status(400)
        .json({ message: 'Withdrawals are not configured for this settlement account.' })
    }

    const transferData = await squadRequest('/payout/transfer', {
      method: 'POST',
      body: {
        remark: 'DMDAS representative withdrawal',
        bank_code: account.bankCode,
        currency_id: 'NGN',
        amount: String(amount),
        account_number: account.accountNumber,
        transaction_reference: withdrawal.reference,
        account_name: account.accountName
      }
    }).catch(async error => {
      await Withdrawal.findByIdAndUpdate(withdrawal._id, {
        $set: { status: 'Failed' }
      })
      await invalidateRepPortal(req.user._id)
      throw error
    })

    const transferStatus = String(
      transferData.data?.transaction_status || transferData.data?.status || ''
    ).toLowerCase()
    const updatedWithdrawal = await Withdrawal.findByIdAndUpdate(withdrawal._id, {
      $set: {
        status: ['success', 'completed', 'approved'].includes(transferStatus) ? 'Completed' : 'Pending'
      }
    }, { new: true })
    await invalidateRepPortal(req.user._id)

    return res.status(201).json({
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
      .status(500)
      .json({ message: 'Unable to create withdrawal request.' })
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
