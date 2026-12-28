import React, { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { 
  Users, 
  Search, 
  ChevronDown, 
  Target, 
  Plus,
  X,
  Check,
  Eye,
  UserCog,
  Edit2,
  Trash2,
  Activity,
  TrendingUp,
  Settings,
  Save,
  Zap,
  ArrowLeft
} from 'lucide-react'
import { ClipboardList, Loader2, MessageCircle, Share2, ExternalLink, RefreshCw, Play, Clock } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { collection, getDocs, query, orderBy, limit, doc, setDoc, getDoc, updateDoc } from 'firebase/firestore'
import { db } from '../services/firebase'
import { workoutService, goalService, creditService, trainerService, tokenUsageService } from '../services/firestore'
import { analyticsService } from '../services/analyticsService'
import { socialService } from '../services/socialService'
import { format, formatDistanceToNow } from 'date-fns'
import usePageTitle from '../utils/usePageTitle'
import AdminUserSummary from '../components/AdminUserSummary'

const ADMIN_EMAILS = ['charltonuw@gmail.com']

export default function AdminPage() {
  const navigate = useNavigate()
  usePageTitle('Admin')
  const { user, userProfile, isRealAdmin, startImpersonating: startContextImpersonation, impersonating: contextImpersonating } = useAuth()
  const [users, setUsers] = useState([])
  const [selectedUser, setSelectedUser] = useState(null)
  const [impersonating, setImpersonating] = useState(null)
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [userWorkouts, setUserWorkouts] = useState([])
  const [userGoals, setUserGoals] = useState([])
  const [userAiUsage, setUserAiUsage] = useState(null)
  const [showGoalModal, setShowGoalModal] = useState(false)
  const [showWorkoutModal, setShowWorkoutModal] = useState(false)
  const [editingGoal, setEditingGoal] = useState(null)
  const [activeTab, setActiveTab] = useState('users') // 'users', 'activity', 'usage', 'settings', 'trainers', or 'feedback'
  const [activityData, setActivityData] = useState(null)

  // Trainer management state
  const [trainerApplications, setTrainerApplications] = useState([])
  const [trainerAppsLoading, setTrainerAppsLoading] = useState(false)
  const [trainerActionLoading, setTrainerActionLoading] = useState(null)

  // Feedback state
  const [feedbackItems, setFeedbackItems] = useState([])
  const [feedbackLoading, setFeedbackLoading] = useState(false)

  // Social engine state
  const [socialSettings, setSocialSettings] = useState(null)
  const [socialThreads, setSocialThreads] = useState([])
  const [socialStats, setSocialStats] = useState(null)
  const [socialLoading, setSocialLoading] = useState(false)
  const [socialSettingsSaving, setSocialSettingsSaving] = useState(false)
  const [socialSettingsSaved, setSocialSettingsSaved] = useState(false)
  const [socialGenerating, setSocialGenerating] = useState(false)
  const [socialPosting, setSocialPosting] = useState(null)
  const [socialSubTab, setSocialSubTab] = useState('dashboard')
  const [expandedThread, setExpandedThread] = useState(null)
  
  // AI Settings state
  const [aiSettings, setAiSettings] = useState({
    painThresholdMin: 3,
    painThresholdCount: 2,
    defaultModel: 'standard',
    rateLimitHourly: 8,
    rateLimitDaily: 25,
    overageCreditMultiplier: 3,
  })
  const [settingsSaving, setSettingsSaving] = useState(false)
  const [settingsSaved, setSettingsSaved] = useState(false)
  const [creditAmount, setCreditAmount] = useState('')
  const [creditLoading, setCreditLoading] = useState(false)
  const [activityLoading, setActivityLoading] = useState(false)
  const [hideAdminActivity, setHideAdminActivity] = useState(true)
  const [usageData, setUsageData] = useState([])
  const [usageLoading, setUsageLoading] = useState(false)
  const [usageFilter, setUsageFilter] = useState('')
  const [expandedUsage, setExpandedUsage] = useState(null)
  const [goalForm, setGoalForm] = useState({
    lift: '',
    metricType: 'weight',
    currentValue: '',
    targetValue: '',
    targetDate: '',
    notes: ''
  })

  const COMMON_LIFTS = [
    'Bench Press', 'Squat', 'Deadlift', 'Overhead Press', 'Barbell Row',
    'Pull-ups', 'Incline Bench', 'Romanian Deadlift', 'Front Squat', 'Close Grip Bench',
    'Dead Hang', 'Plank', 'Dips', 'Chin-ups'
  ]

  const METRIC_LABELS = {
    weight: { label: 'Weight', unit: 'lbs' },
    reps: { label: 'Reps', unit: 'reps' },
    time: { label: 'Time', unit: 'seconds' }
  }

  // Check if current user is admin
  const isAdmin = isRealAdmin

  useEffect(() => {
    if (!isAdmin) {
      navigate('/dashboard')
      return
    }
    loadUsers()
  }, [isAdmin, navigate])

  const loadUsers = async () => {
    try {
      const q = query(collection(db, 'users'), orderBy('displayName'))
      const snapshot = await getDocs(q)
      const userData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }))
      setUsers(userData)
    } catch (error) {
      console.error('Error loading users:', error)
    } finally {
      setLoading(false)
    }
  }

  const selectUser = async (selectedUserData) => {
    setSelectedUser(selectedUserData)
    setImpersonating(selectedUserData)
    setCreditAmount('')
    setUserAiUsage(null)
    
    // Load user's workouts and goals
    try {
      const [workouts, goals] = await Promise.all([
        workoutService.getByUser(selectedUserData.uid, 20),
        goalService.getByUser(selectedUserData.uid)
      ])
      setUserWorkouts(workouts)
      setUserGoals(goals)
    } catch (error) {
      console.error('Error loading user data:', error)
    }
  }

  const handleAddCredits = async () => {
    if (!selectedUser || !creditAmount) return
    const amount = parseInt(creditAmount)
    if (isNaN(amount) || amount === 0) return
    
    setCreditLoading(true)
    try {
      await creditService.add(selectedUser.uid, amount)
      // Update local state
      const newCredits = (selectedUser.credits ?? 0) + amount
      setSelectedUser(prev => ({ ...prev, credits: newCredits }))
      setUsers(prev => prev.map(u => 
        u.uid === selectedUser.uid ? { ...u, credits: newCredits } : u
      ))
      setCreditAmount('')
    } catch (error) {
      console.error('Error adding credits:', error)
      alert('Failed to add credits')
    } finally {
      setCreditLoading(false)
    }
  }

  const loadActivityData = async () => {
    setActivityLoading(true)
    try {
      const data = await analyticsService.getActivitySummary(7)
      setActivityData(data)
    } catch (error) {
      console.error('Error loading activity:', error)
    } finally {
      setActivityLoading(false)
    }
  }

  // Re-aggregate activity data when admin filter changes
  const filteredActivity = useMemo(() => {
    if (!activityData?.allEvents) return activityData
    
    const events = hideAdminActivity
      ? activityData.allEvents.filter(e => !e.adminUid)
      : activityData.allEvents

    const uniqueUsers = new Set(events.map(e => e.userId))
    const actionCounts = {}
    const pageCounts = {}
    const dailyActive = {}
    const userActivity = {}

    events.forEach(event => {
      actionCounts[event.action] = (actionCounts[event.action] || 0) + 1
      if (event.action === 'page_view' && event.metadata?.page) {
        pageCounts[event.metadata.page] = (pageCounts[event.metadata.page] || 0) + 1
      }
      const date = event.timestamp?.toDate?.()
      if (date) {
        const dateKey = date.toISOString().split('T')[0]
        if (!dailyActive[dateKey]) dailyActive[dateKey] = new Set()
        dailyActive[dateKey].add(event.userId)
      }
      if (!userActivity[event.userId]) {
        userActivity[event.userId] = { actions: 0, lastSeen: null }
      }
      userActivity[event.userId].actions++
      if (!userActivity[event.userId].lastSeen ||
          (event.timestamp?.toDate?.() > userActivity[event.userId].lastSeen)) {
        userActivity[event.userId].lastSeen = event.timestamp?.toDate?.()
      }
    })

    const dailyActiveCounts = Object.entries(dailyActive).map(([date, users]) => ({
      date, count: users.size
    })).sort((a, b) => a.date.localeCompare(b.date))

    return {
      ...activityData,
      totalEvents: events.length,
      uniqueUsers: uniqueUsers.size,
      actionCounts,
      pageCounts,
      dailyActiveCounts,
      userActivity,
      recentEvents: events.slice(0, 50),
    }
  }, [activityData, hideAdminActivity])

  // Load activity when tab changes
  useEffect(() => {
    if (activeTab === 'activity' && !activityData) {
      loadActivityData()
    }
    if (activeTab === 'usage') {
      loadUsageData()
    }
    if (activeTab === 'settings') {
      loadSettings()
    }
    if (activeTab === 'trainers' && trainerApplications.length === 0) {
      loadTrainerApplications()
    }
    if (activeTab === 'feedback' && feedbackItems.length === 0) {
      loadFeedback()
    }
    if (activeTab === 'social' && !socialStats) {
      loadSocialData()
    }
  }, [activeTab])

  const loadFeedback = async () => {
    setFeedbackLoading(true)
    try {
      const q = query(collection(db, 'feedback'), orderBy('createdAt', 'desc'), limit(50))
      const snap = await getDocs(q)
      setFeedbackItems(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    } catch (e) {
      console.error('Failed to load feedback:', e)
    } finally {
      setFeedbackLoading(false)
    }
  }

  const updateFeedbackStatus = async (feedbackId, status) => {
    try {
      await updateDoc(doc(db, 'feedback', feedbackId), { status })
      setFeedbackItems(prev => prev.map(f => f.id === feedbackId ? { ...f, status } : f))
    } catch (e) {
      console.error('Failed to update feedback:', e)
    }
  }

  // ─── Social engine functions ───
  const DEFAULT_SOCIAL_SETTINGS = {
    enabled: false,
    frequencyHours: 12,
    topicWeights: { bench_technique: 20, programming: 15, nutrition: 10, recovery: 10, myth_busting: 15, motivation: 5, app_promo: 15, hot_takes: 10 },
    contentTypeMix: { education: 50, promo: 25, engagement: 25 },
    threadLength: { min: 4, max: 8 },
    totalThreadsPosted: 0,
  }

  const TOPIC_LABELS = {
    bench_technique: 'Bench Technique',
    programming: 'Programming',
    nutrition: 'Nutrition',
    recovery: 'Recovery',
    myth_busting: 'Myth Busting',
    motivation: 'Motivation',
    app_promo: 'App Promo',
    hot_takes: 'Hot Takes',
  }

  const loadSocialData = async () => {
    setSocialLoading(true)
    try {
      const [settings, threads, stats] = await Promise.all([
        socialService.getSettings(),
        socialService.getThreads(null, 100),
        socialService.getStats(),
      ])
      setSocialSettings(settings || { ...DEFAULT_SOCIAL_SETTINGS })
      setSocialThreads(threads)
      setSocialStats(stats)
    } catch (e) {
      console.error('Failed to load social data:', e)
    } finally {
      setSocialLoading(false)
    }
  }

  const handleSaveSocialSettings = async () => {
    if (!socialSettings) return
    setSocialSettingsSaving(true)
    setSocialSettingsSaved(false)
    try {
      await socialService.saveSettings(socialSettings)
      setSocialSettingsSaved(true)
      setTimeout(() => setSocialSettingsSaved(false), 2000)
    } catch (e) {
      console.error('Failed to save social settings:', e)
    } finally {
      setSocialSettingsSaving(false)
    }
  }

  const handleGenerateThread = async (andPost = false) => {
    setSocialGenerating(true)
    try {
      const result = await socialService.generateThread()
      if (andPost && result.threadId) {
        setSocialPosting(result.threadId)
        await socialService.postThread(result.threadId)
        setSocialPosting(null)
      }
      await loadSocialData()
    } catch (e) {
      console.error('Failed to generate thread:', e)
      alert('Failed: ' + e.message)
    } finally {
      setSocialGenerating(false)
      setSocialPosting(null)
    }
  }

  const handlePostThread = async (threadId) => {
    setSocialPosting(threadId)
    try {
      await socialService.postThread(threadId)
      await loadSocialData()
    } catch (e) {
      console.error('Failed to post thread:', e)
      alert('Failed: ' + e.message)
    } finally {
      setSocialPosting(null)
    }
  }

  const handleDeleteThread = async (threadId) => {
    if (!confirm('Delete this thread?')) return
    try {
      await socialService.deleteThread(threadId)
      setSocialThreads(prev => prev.filter(t => t.id !== threadId))
      setSocialStats(prev => prev ? { ...prev, queued: prev.queued - 1 } : prev)
    } catch (e) {
      console.error('Failed to delete thread:', e)
    }
  }

  const handleRetryThread = async (threadId) => {
    try {
      await socialService.retryThread(threadId)
      await loadSocialData()
    } catch (e) {
      console.error('Failed to retry thread:', e)
    }
  }

  const loadTrainerApplications = async () => {
    setTrainerAppsLoading(true)
    try {
      const apps = await trainerService.getPendingApplications()
      setTrainerApplications(apps)
    } catch (err) {
      console.error('Error loading trainer applications:', err)
    } finally {
      setTrainerAppsLoading(false)
    }
  }

  const handleTrainerAppReview = async (appId, status) => {
    setTrainerActionLoading(appId)
    try {
      await trainerService.reviewApplication(appId, status)
      setTrainerApplications(prev => prev.filter(a => a.id !== appId))
    } catch (err) {
      console.error('Error reviewing application:', err)
      alert('Failed to process application')
    } finally {
      setTrainerActionLoading(null)
    }
  }

  const handleToggleTrainer = async (userId, currentStatus) => {
    try {
      const userRef = doc(db, 'users', userId)
      await updateDoc(userRef, { isTrainer: !currentStatus })
      setUsers(prev => prev.map(u =>
        u.id === userId ? { ...u, isTrainer: !currentStatus } : u
      ))
    } catch (err) {
      console.error('Error toggling trainer status:', err)
    }
  }

  const loadSettings = async () => {
    try {
      const settingsDoc = await getDoc(doc(db, 'settings', 'ai'))
      if (settingsDoc.exists()) {
        setAiSettings({
          painThresholdMin: settingsDoc.data().painThresholdMin ?? 3,
          painThresholdCount: settingsDoc.data().painThresholdCount ?? 2,
          defaultModel: settingsDoc.data().defaultModel ?? 'standard',
          rateLimitHourly: settingsDoc.data().rateLimitHourly ?? 8,
          rateLimitDaily: settingsDoc.data().rateLimitDaily ?? 25,
          overageCreditMultiplier: settingsDoc.data().overageCreditMultiplier ?? 3,
        })
      }
    } catch (error) {
      console.error('Error loading settings:', error)
    }
  }

  const saveSettings = async () => {
    setSettingsSaving(true)
    setSettingsSaved(false)
    try {
      await setDoc(doc(db, 'settings', 'ai'), {
        painThresholdMin: aiSettings.painThresholdMin,
        painThresholdCount: aiSettings.painThresholdCount,
        defaultModel: aiSettings.defaultModel,
        rateLimitHourly: aiSettings.rateLimitHourly,
        rateLimitDaily: aiSettings.rateLimitDaily,
        overageCreditMultiplier: aiSettings.overageCreditMultiplier,
        updatedAt: new Date(),
        updatedBy: user.uid,
      })
      setSettingsSaved(true)
      setTimeout(() => setSettingsSaved(false), 2000)
    } catch (error) {
      console.error('Error saving settings:', error)
      alert('Failed to save settings')
    } finally {
      setSettingsSaving(false)
    }
  }

  const loadUsageData = async () => {
    setUsageLoading(true)
    try {
      const q = query(
        collection(db, 'tokenUsage'),
        orderBy('createdAt', 'desc'),
        limit(200)
      )
      const snapshot = await getDocs(q)
      const data = snapshot.docs.map(doc => {
        const d = { id: doc.id, ...doc.data() }
        // Calculate cost for records missing it (old ask-assistant records)
        if (!d.estimatedCost && d.promptTokens && d.completionTokens) {
          if (d.model === 'gpt-4o') {
            d.estimatedCost = (d.promptTokens / 1e6) * 2.50 + (d.completionTokens / 1e6) * 10.00
          } else {
            // gpt-4o-mini default
            d.estimatedCost = (d.promptTokens / 1e6) * 0.15 + (d.completionTokens / 1e6) * 0.60
          }
        }
        return d
      })
      setUsageData(data)
    } catch (error) {
      console.error('Error loading usage:', error)
    } finally {
      setUsageLoading(false)
    }
  }

  const handleCreateGoal = async (e) => {
    e.preventDefault()
    if (!impersonating) return

    try {
      const currentVal = parseInt(goalForm.currentValue) || 0
      const goalData = {
        lift: goalForm.lift,
        metricType: goalForm.metricType,
        currentValue: currentVal,
        startValue: currentVal,
        targetValue: parseInt(goalForm.targetValue),
        targetDate: goalForm.targetDate,
        notes: goalForm.notes || '',
        status: 'active'
      }
      
      // Only add weight fields for weight-type goals
      if (goalForm.metricType === 'weight') {
        goalData.currentWeight = currentVal
        goalData.startWeight = currentVal
        goalData.targetWeight = parseInt(goalForm.targetValue)
      }

      if (editingGoal) {
        await goalService.update(editingGoal.id, goalData)
        setUserGoals(prev => prev.map(g => g.id === editingGoal.id ? { ...g, ...goalData } : g))
      } else {
        const newGoal = await goalService.create(impersonating.uid, goalData)
        setUserGoals(prev => [...prev, { ...newGoal, ...goalData }])
      }
      setShowGoalModal(false)
      setEditingGoal(null)
      setGoalForm({
        lift: '',
        metricType: 'weight',
        currentValue: '',
        targetValue: '',
        targetDate: '',
        notes: ''
      })
    } catch (error) {
      console.error('Error saving goal:', error)
      alert('Failed to save goal')
    }
  }

  const handleDeleteGoal = async (goalId) => {
    if (!confirm('Delete this goal?')) return
    try {
      await goalService.delete(goalId)
      setUserGoals(prev => prev.filter(g => g.id !== goalId))
    } catch (error) {
      console.error('Error deleting goal:', error)
      alert('Failed to delete goal')
    }
  }

  const handleDeleteWorkout = async (workoutId) => {
    if (!confirm('Delete this workout?')) return
    try {
      await workoutService.delete(workoutId)
      setUserWorkouts(prev => prev.filter(w => w.id !== workoutId))
    } catch (error) {
      console.error('Error deleting workout:', error)
      alert('Failed to delete workout')
    }
  }

  const handleEditGoal = (goal) => {
    setEditingGoal(goal)
    setGoalForm({
      lift: goal.lift,
      metricType: goal.metricType || 'weight',
      currentValue: (goal.currentValue ?? goal.currentWeight ?? '').toString(),
      targetValue: (goal.targetValue ?? goal.targetWeight ?? '').toString(),
      targetDate: goal.targetDate || '',
      notes: goal.notes || ''
    })
    setShowGoalModal(true)
  }

  const filteredUsers = users.filter(u => 
    u.displayName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    u.email?.toLowerCase().includes(searchQuery.toLowerCase())
  )

  if (!isAdmin) {
    return null
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 overflow-x-hidden">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-display text-iron-100 flex items-center gap-3">
          <UserCog className="w-7 h-7 text-flame-500" />
          Admin
        </h1>
      </div>

      {/* Tabs — horizontal scroll, icon-only on mobile */}
      <div className="flex gap-1 mb-6 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 scrollbar-hide">
        {[
          { key: 'users', icon: Users, label: 'Users' },
          { key: 'activity', icon: Activity, label: 'Activity' },
          { key: 'usage', icon: TrendingUp, label: 'Usage' },
          { key: 'settings', icon: Settings, label: 'Settings' },
          { key: 'trainers', icon: ClipboardList, label: 'Trainers' },
          { key: 'feedback', icon: MessageCircle, label: 'Feedback' },
          { key: 'social', icon: Share2, label: 'Social' },
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap flex-shrink-0 ${
              activeTab === tab.key
                ? 'bg-flame-500/15 text-flame-400 border border-flame-500/30'
                : 'text-iron-500 hover:text-iron-300 hover:bg-iron-800/50 border border-transparent'
            }`}
          >
            <tab.icon className="w-4 h-4" />
            <span className="hidden sm:inline">{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Impersonation Banner */}
      {impersonating && (
        <div className="mb-6 p-4 bg-purple-500/10 border border-purple-500/30 rounded-xl flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <Eye className="w-5 h-5 text-purple-400" />
            <span className="text-purple-200">
              Viewing as: <strong>{impersonating.displayName || impersonating.email}</strong>
            </span>
          </div>
          <button
            onClick={() => {
              setImpersonating(null)
              setSelectedUser(null)
              setUserWorkouts([])
              setUserGoals([])
            }}
            className="text-purple-400 hover:text-purple-300 text-sm"
          >
            Clear Selection
          </button>
        </div>
      )}

      {activeTab === 'users' ? (
      <>
      <div className="grid lg:grid-cols-[320px_1fr] gap-6">
        {/* User List — collapsible on mobile when user selected */}
        <div className={`card-steel rounded-xl ${selectedUser ? 'hidden lg:block' : ''}`}>
          <div className="p-3 border-b border-iron-800">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-iron-500" />
              <input
                type="text"
                placeholder="Search users..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="input-field w-full pl-10 py-2 text-sm"
              />
            </div>
          </div>

          <div className="max-h-[calc(100vh-200px)] overflow-y-auto">
            {loading ? (
              <div className="p-8 text-center">
                <div className="w-6 h-6 border-2 border-flame-500 border-t-transparent rounded-full animate-spin mx-auto" />
              </div>
            ) : filteredUsers.length > 0 ? (
              <div>
                {filteredUsers.map(u => (
                  <button
                    key={u.id}
                    onClick={() => selectUser(u)}
                    className={`w-full px-3 py-2.5 text-left transition-colors flex items-center gap-2.5 border-b border-iron-800/50
                      ${selectedUser?.id === u.id
                        ? 'bg-flame-500/10 border-l-2 border-l-flame-500'
                        : 'hover:bg-iron-800/50 border-l-2 border-l-transparent'
                      }`}
                  >
                    <img
                      src={u.photoURL || '/default-avatar.png'}
                      alt={u.displayName}
                      className="w-8 h-8 rounded-full flex-shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-iron-100 truncate">
                        {u.displayName || 'No Name'}
                      </p>
                      <p className="text-xs text-iron-500 truncate">{u.email}</p>
                    </div>
                    <span className="flex items-center gap-0.5 text-xs text-flame-400/70 flex-shrink-0 tabular-nums">
                      <Zap className="w-3 h-3" />{u.credits ?? 0}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="p-8 text-center text-iron-500 text-sm">
                No users found
              </div>
            )}
          </div>
        </div>

        {/* User Details */}
        <div className="space-y-4 min-w-0">
          {selectedUser ? (
            <>
              {/* Back button on mobile */}
              <button
                onClick={() => setSelectedUser(null)}
                className="lg:hidden flex items-center gap-2 text-sm text-iron-400 hover:text-iron-200 mb-2"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to users
              </button>

              {/* Profile + Stats + Credits — unified card */}
              <div className="card-steel rounded-xl overflow-hidden">
                {/* Profile row */}
                <div className="p-4 flex items-center gap-3 border-b border-iron-800/50">
                  <img
                    src={selectedUser.photoURL || '/default-avatar.png'}
                    alt={selectedUser.displayName}
                    className="w-12 h-12 rounded-full flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <h2 className="text-lg font-display text-iron-100 truncate">
                      {selectedUser.displayName || 'No Name'}
                    </h2>
                    <p className="text-sm text-iron-500 truncate">{selectedUser.email}</p>
                    <p className="text-[10px] text-iron-600 truncate font-mono mt-0.5">
                      {selectedUser.uid}
                    </p>
                  </div>
                  <button
                    onClick={async () => {
                      await startContextImpersonation(selectedUser.uid)
                      navigate('/today')
                    }}
                    className="px-3 py-2 bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 flex-shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    View as User
                  </button>
                </div>

                {/* Stats row */}
                <div className="grid grid-cols-4 divide-x divide-iron-800/50">
                  <div className="text-center py-3">
                    <p className="text-lg font-display text-iron-100">{userWorkouts.length}</p>
                    <p className="text-[10px] text-iron-500">Workouts</p>
                  </div>
                  <div className="text-center py-3">
                    <p className="text-lg font-display text-iron-100">{userGoals.filter(g => g.status === 'active').length}</p>
                    <p className="text-[10px] text-iron-500">Goals</p>
                  </div>
                  <div className="text-center py-3">
                    <p className="text-lg font-display text-iron-100">
                      {userWorkouts.filter(w => w.status === 'scheduled').length}
                    </p>
                    <p className="text-[10px] text-iron-500">Scheduled</p>
                  </div>
                  <div className="text-center py-3">
                    <p className="text-lg font-display text-flame-400">{selectedUser.credits ?? 0}</p>
                    <p className="text-[10px] text-iron-500">Credits</p>
                  </div>
                </div>

                {/* Credits + Settings — compact inline */}
                <div className="p-3 border-t border-iron-800/50 space-y-3">
                  {/* Credit management */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-iron-500 flex items-center gap-1"><Zap className="w-3 h-3 text-flame-400" />Credits:</span>
                    <div className="flex gap-1">
                      {[10, 25, 50, 100].map(amt => (
                        <button
                          key={amt}
                          onClick={() => setCreditAmount(String(amt))}
                          className={`px-2 py-0.5 text-xs rounded transition-colors ${
                            creditAmount === String(amt)
                              ? 'bg-flame-500 text-white'
                              : 'bg-iron-800 text-iron-400 hover:bg-iron-700'
                          }`}
                        >
                          +{amt}
                        </button>
                      ))}
                    </div>
                    <input
                      type="number"
                      value={creditAmount}
                      onChange={(e) => setCreditAmount(e.target.value)}
                      placeholder="Cust."
                      className="input-field w-16 text-xs py-1 px-2"
                    />
                    <button
                      onClick={handleAddCredits}
                      disabled={creditLoading || !creditAmount}
                      className="px-2.5 py-1 bg-flame-500 hover:bg-flame-600 disabled:bg-iron-700 disabled:text-iron-500 text-white text-xs rounded-lg transition-colors flex items-center gap-1"
                    >
                      {creditLoading ? (
                        <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <Plus className="w-3 h-3" />
                      )}
                      Add
                    </button>
                  </div>

                  {/* Settings inline */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-iron-500">Personality:</span>
                      <select
                        value={selectedUser.chatPersonality || 'coach'}
                        onChange={async (e) => {
                          try {
                            const userRef = doc(db, 'users', selectedUser.uid)
                            await updateDoc(userRef, { chatPersonality: e.target.value })
                            setSelectedUser(prev => ({ ...prev, chatPersonality: e.target.value }))
                            setUsers(prev => prev.map(u =>
                              u.uid === selectedUser.uid ? { ...u, chatPersonality: e.target.value } : u
                            ))
                          } catch (err) { console.error(err) }
                        }}
                        className="text-xs bg-iron-800 border border-iron-700 rounded px-1.5 py-0.5 text-iron-300"
                      >
                        <option value="coach">Coach</option>
                        <option value="drill-sergeant">Drill Sergeant</option>
                        <option value="bro">Gym Bro</option>
                        <option value="scientist">Scientist</option>
                        <option value="comedian">Trash Talk</option>
                      </select>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-iron-500">Trainer:</span>
                      <button
                        onClick={() => handleToggleTrainer(selectedUser.uid || selectedUser.id, selectedUser.isTrainer)}
                        className={`text-xs px-2 py-0.5 rounded transition-colors ${
                          selectedUser.isTrainer
                            ? 'bg-green-500/20 text-green-400'
                            : 'bg-iron-800 text-iron-400 hover:bg-iron-700'
                        }`}
                      >
                        {selectedUser.isTrainer ? 'Active' : 'No'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* AI Usage */}
              <div className="card-steel p-3 rounded-xl">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-iron-300 flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-blue-400" />
                    AI Chat Usage
                  </span>
                  {userAiUsage && (
                    <button
                      onClick={async () => {
                        try {
                          const userRef = doc(db, 'users', selectedUser.uid)
                          await updateDoc(userRef, { rateLimitResetAt: new Date().toISOString() })
                          setUserAiUsage(null)
                          alert('Rate limit reset signal sent.')
                        } catch (err) {
                          console.error(err)
                          alert('Failed to reset rate limit')
                        }
                      }}
                      className="text-[10px] text-yellow-400 hover:text-yellow-300"
                    >
                      Reset Limits
                    </button>
                  )}
                </div>
                {!userAiUsage ? (
                  <button
                    onClick={async () => {
                      try {
                        const counts = await tokenUsageService.getRecentCounts(selectedUser.uid)
                        setUserAiUsage(counts)
                      } catch { setUserAiUsage({ hourCount: '?', dayCount: '?', total: '?' }) }
                    }}
                    className="text-xs text-flame-400 hover:text-flame-300"
                  >
                    Load usage data
                  </button>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    <div className="text-center p-2 bg-iron-800/40 rounded-lg">
                      <p className="text-base font-display text-iron-100">{userAiUsage.hourCount}</p>
                      <p className="text-[10px] text-iron-500">Hour (8)</p>
                    </div>
                    <div className="text-center p-2 bg-iron-800/40 rounded-lg">
                      <p className="text-base font-display text-iron-100">{userAiUsage.dayCount}</p>
                      <p className="text-[10px] text-iron-500">Day (25)</p>
                    </div>
                    <div className="text-center p-2 bg-iron-800/40 rounded-lg">
                      <p className="text-base font-display text-iron-100">{userAiUsage.total}</p>
                      <p className="text-[10px] text-iron-500">All Time</p>
                    </div>
                  </div>
                )}
              </div>

              {/* Goals & Workouts — side by side on desktop */}
              <div className="grid md:grid-cols-2 gap-4">
                {/* Goals */}
                <div className="card-steel rounded-xl">
                  <div className="flex items-center justify-between p-3 border-b border-iron-800">
                    <h3 className="text-sm font-semibold text-iron-200">Goals</h3>
                    <button
                      onClick={() => setShowGoalModal(true)}
                      className="text-xs text-flame-400 hover:text-flame-300 flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      Add
                    </button>
                  </div>
                  <div className="p-3">
                    {userGoals.length > 0 ? (
                      <div className="space-y-2">
                        {userGoals.map(goal => {
                          const metricType = goal.metricType || 'weight'
                          const unit = METRIC_LABELS[metricType]?.unit || 'lbs'
                          const current = goal.currentValue ?? goal.currentWeight ?? 0
                          const target = goal.targetValue ?? goal.targetWeight ?? 0
                          
                          return (
                            <div key={goal.id} className="flex items-center justify-between p-2 bg-iron-800/40 rounded-lg">
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-iron-100 truncate">{goal.lift}</p>
                                <p className="text-xs text-iron-500">{current} → {target} {unit}</p>
                              </div>
                              <div className="flex items-center gap-1 flex-shrink-0">
                                <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                                  goal.status === 'active' 
                                    ? 'bg-green-500/20 text-green-400' 
                                    : 'bg-iron-700 text-iron-400'
                                }`}>
                                  {goal.status}
                                </span>
                                <button
                                  onClick={() => handleEditGoal(goal)}
                                  className="p-1 text-iron-500 hover:text-iron-200 rounded"
                                >
                                  <Edit2 className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={() => handleDeleteGoal(goal.id)}
                                  className="p-1 text-iron-500 hover:text-red-400 rounded"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    ) : (
                      <p className="text-iron-600 text-center py-4 text-xs">No goals set</p>
                    )}
                  </div>
                </div>

                {/* Recent Workouts */}
                <div className="card-steel rounded-xl">
                  <div className="flex items-center justify-between p-3 border-b border-iron-800">
                    <h3 className="text-sm font-semibold text-iron-200">Recent Workouts</h3>
                    <button
                      onClick={() => navigate(`/workouts/new?userId=${selectedUser.uid}`)}
                      className="text-xs text-iron-400 hover:text-iron-200 flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      Create
                    </button>
                  </div>
                  <div className="p-3">
                    {userWorkouts.length > 0 ? (
                      <div className="space-y-2">
                        {userWorkouts.slice(0, 5).map(workout => {
                          const date = workout.date?.toDate ? workout.date.toDate() : new Date(workout.date)
                          return (
                            <div key={workout.id} className="flex items-center justify-between p-2 bg-iron-800/40 rounded-lg">
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-iron-100 truncate">{workout.name || 'Workout'}</p>
                                <p className="text-xs text-iron-500">
                                  {format(date, 'MMM d')} · {workout.exercises?.length || 0} ex
                                </p>
                              </div>
                              <div className="flex items-center gap-1 flex-shrink-0">
                                <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                                  workout.status === 'completed' 
                                    ? 'bg-green-500/20 text-green-400' 
                                    : 'bg-yellow-500/20 text-yellow-400'
                                }`}>
                                  {workout.workoutType === 'cardio' ? 'cardio' : workout.status?.slice(0, 4)}
                                </span>
                                <button
                                  onClick={() => navigate(`/workouts/${workout.id}`)}
                                  className="p-1 text-iron-500 hover:text-iron-200 rounded"
                                >
                                  <Edit2 className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={() => handleDeleteWorkout(workout.id)}
                                  className="p-1 text-iron-500 hover:text-red-400 rounded"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    ) : (
                      <p className="text-iron-600 text-center py-4 text-xs">No workouts yet</p>
                    )}
                  </div>
                </div>
              </div>

              {/* AI Summary */}
              <AdminUserSummary userId={selectedUser.uid} userName={selectedUser.displayName} />
            </>
          ) : (
            <div className="card-steel p-12 rounded-xl text-center">
              <Users className="w-12 h-12 text-iron-700 mx-auto mb-3" />
              <h3 className="text-lg font-display text-iron-400 mb-1">Select a User</h3>
              <p className="text-iron-600 text-sm">
                Choose a user from the list to manage
              </p>
            </div>
          )}
        </div>
      </div>
      </>
      ) : activeTab === 'activity' ? (
        /* Activity Tab */
        <div className="space-y-6">
          {activityLoading ? (
            <div className="card-steel p-12 text-center">
              <div className="w-8 h-8 border-2 border-flame-500 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-iron-500 mt-4">Loading activity data...</p>
            </div>
          ) : filteredActivity ? (
            <>
              {/* Admin filter toggle */}
              <div className="flex items-center justify-end">
                <label className="flex items-center gap-2 cursor-pointer">
                  <span className="text-sm text-iron-400">Hide admin activity</span>
                  <button
                    onClick={() => setHideAdminActivity(prev => !prev)}
                    className={`relative w-10 h-5 rounded-full transition-colors ${hideAdminActivity ? 'bg-flame-500' : 'bg-iron-700'}`}
                  >
                    <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${hideAdminActivity ? 'translate-x-5' : ''}`} />
                  </button>
                </label>
              </div>

              {/* Summary Stats */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="card-steel p-4 text-center">
                  <p className="text-3xl font-display text-flame-400">{filteredActivity.uniqueUsers}</p>
                  <p className="text-sm text-iron-500">Active Users (7d)</p>
                </div>
                <div className="card-steel p-4 text-center">
                  <p className="text-3xl font-display text-iron-100">{filteredActivity.totalEvents}</p>
                  <p className="text-sm text-iron-500">Total Events</p>
                </div>
                <div className="card-steel p-4 text-center">
                  <p className="text-3xl font-display text-green-400">{filteredActivity.actionCounts?.workout_created || 0}</p>
                  <p className="text-sm text-iron-500">Workouts Created</p>
                </div>
                <div className="card-steel p-4 text-center">
                  <p className="text-3xl font-display text-orange-400">{filteredActivity.actionCounts?.cardio_logged || 0}</p>
                  <p className="text-sm text-iron-500">Cardio Logged</p>
                </div>
              </div>

              {/* Daily Active Users Chart */}
              <div className="card-steel p-4">
                <h3 className="font-display text-lg text-iron-100 mb-4">Daily Active Users</h3>
                <div className="flex items-end gap-2 h-32">
                  {filteredActivity.dailyActiveCounts?.map((day, i) => (
                    <div key={day.date} className="flex-1 flex flex-col items-center gap-1">
                      <div 
                        className="w-full bg-flame-500 rounded-t"
                        style={{ height: `${Math.max(8, (day.count / Math.max(...filteredActivity.dailyActiveCounts.map(d => d.count), 1)) * 100)}%` }}
                      />
                      <span className="text-xs text-iron-500">{format(new Date(day.date), 'EEE')}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Page Views */}
              <div className="grid md:grid-cols-2 gap-6">
                <div className="card-steel p-4">
                  <h3 className="font-display text-lg text-iron-100 mb-4">Top Pages</h3>
                  <div className="space-y-2">
                    {Object.entries(filteredActivity.pageCounts || {})
                      .sort(([,a], [,b]) => b - a)
                      .slice(0, 8)
                      .map(([page, count]) => (
                        <div key={page} className="flex justify-between items-center py-2 border-b border-iron-800 last:border-0">
                          <span className="text-iron-300 text-sm">{page}</span>
                          <span className="text-flame-400 font-medium">{count}</span>
                        </div>
                      ))}
                  </div>
                </div>

                <div className="card-steel p-4">
                  <h3 className="font-display text-lg text-iron-100 mb-4">Action Breakdown</h3>
                  <div className="space-y-2">
                    {Object.entries(filteredActivity.actionCounts || {})
                      .sort(([,a], [,b]) => b - a)
                      .map(([action, count]) => (
                        <div key={action} className="flex justify-between items-center py-2 border-b border-iron-800 last:border-0">
                          <span className="text-iron-300 text-sm">{action.replace(/_/g, ' ')}</span>
                          <span className="text-iron-400 font-medium">{count}</span>
                        </div>
                      ))}
                  </div>
                </div>
              </div>

              {/* Recent Activity */}
              <div className="card-steel p-4">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-display text-lg text-iron-100">Recent Activity</h3>
                  <button 
                    onClick={loadActivityData}
                    className="text-sm text-flame-400 hover:text-flame-300"
                  >
                    Refresh
                  </button>
                </div>
                <div className="space-y-2 max-h-[400px] overflow-y-auto">
                  {filteredActivity.recentEvents?.map((event) => {
                    const eventUser = users.find(u => u.uid === event.userId)
                    return (
                      <div key={event.id} className="flex items-center gap-3 py-2 border-b border-iron-800 last:border-0">
                        <div className="w-8 h-8 rounded-full bg-iron-800 flex items-center justify-center text-iron-400 text-xs">
                          {eventUser?.displayName?.[0] || '?'}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-iron-200 truncate">
                            <span className="text-iron-400">{eventUser?.displayName || 'Unknown'}</span>
                            {' · '}
                            <span className="text-flame-400">{event.action.replace(/_/g, ' ')}</span>
                            {event.metadata?.page && <span className="text-iron-500"> {event.metadata.page}</span>}
                          </p>
                          <p className="text-xs text-iron-600">
                            {event.timestamp?.toDate && formatDistanceToNow(event.timestamp.toDate(), { addSuffix: true })}
                          </p>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </>
          ) : (
            <div className="card-steel p-12 text-center">
              <Activity className="w-12 h-12 text-iron-600 mx-auto mb-4" />
              <p className="text-iron-500">No activity data yet</p>
            </div>
          )}
        </div>
      ) : activeTab === 'usage' ? (
        /* Usage Tab */
        <div className="space-y-6">
          {/* Filter */}
          <div className="card-steel p-4 flex items-end gap-4 flex-wrap">
            <div className="flex-1 min-w-[200px]">
              <label className="text-sm text-iron-400 mb-2 block">Filter by User</label>
              <select
                value={usageFilter}
                onChange={(e) => setUsageFilter(e.target.value)}
                className="input-field w-full max-w-xs"
              >
                <option value="">All Users</option>
                {users.map(u => (
                  <option key={u.uid} value={u.uid}>{u.displayName || u.email}</option>
                ))}
              </select>
            </div>
            <button
              onClick={loadUsageData}
              disabled={usageLoading}
              className="text-sm text-flame-400 hover:text-flame-300 disabled:opacity-50"
            >
              Refresh
            </button>
          </div>

          {usageLoading ? (
            <div className="card-steel p-12 text-center">
              <div className="w-8 h-8 border-2 border-flame-500 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-iron-500 mt-4">Loading usage data...</p>
            </div>
          ) : (
            <>
              {/* Usage Summary */}
              {(() => {
                const filtered = usageFilter 
                  ? usageData.filter(u => u.userId === usageFilter)
                  : usageData
                const totalTokens = filtered.reduce((sum, u) => sum + (u.totalTokens || 0), 0)
                const totalCost = filtered.reduce((sum, u) => sum + (u.estimatedCost || 0), 0)
                
                // Feature breakdown
                const byFeature = {}
                const FEATURE_LABELS = {
                  'generate-workout': 'Workout Gen',
                  'generate-group-workout': 'Group Gen',
                  'ask-assistant': 'AI Chat',
                  'form-check': 'Form Check',
                }
                filtered.forEach(r => {
                  const label = FEATURE_LABELS[r.feature] || r.feature || 'other'
                  if (!byFeature[label]) byFeature[label] = { tokens: 0, requests: 0, cost: 0 }
                  byFeature[label].tokens += r.totalTokens || 0
                  byFeature[label].requests += 1
                  byFeature[label].cost += r.estimatedCost || 0
                })
                
                return (
                  <>
                    <div className="grid grid-cols-3 gap-4">
                      <div className="card-steel p-4 text-center">
                        <p className="text-3xl font-display text-flame-400">{filtered.length}</p>
                        <p className="text-sm text-iron-500">Total Requests</p>
                      </div>
                      <div className="card-steel p-4 text-center">
                        <p className="text-3xl font-display text-iron-100">{(totalTokens / 1000).toFixed(1)}k</p>
                        <p className="text-sm text-iron-500">Tokens Used</p>
                      </div>
                      <div className="card-steel p-4 text-center">
                        <p className="text-3xl font-display text-green-400">${totalCost.toFixed(4)}</p>
                        <p className="text-sm text-iron-500">Est. Cost</p>
                      </div>
                    </div>
                    
                    {/* Feature Breakdown */}
                    {Object.keys(byFeature).length > 0 && (
                      <div className="card-steel p-4">
                        <p className="text-xs text-iron-500 font-medium uppercase tracking-wider mb-3">Cost by Feature</p>
                        <div className="space-y-2">
                          {Object.entries(byFeature)
                            .sort((a, b) => b[1].cost - a[1].cost)
                            .map(([feature, data]) => (
                              <div key={feature} className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <span className={`w-2 h-2 rounded-full ${
                                    feature === 'AI Chat' ? 'bg-purple-400' 
                                    : feature === 'Workout Gen' ? 'bg-blue-400' 
                                    : feature === 'Group Gen' ? 'bg-cyan-400' 
                                    : 'bg-iron-400'
                                  }`} />
                                  <span className="text-sm text-iron-300">{feature}</span>
                                </div>
                                <div className="text-right text-sm">
                                  <span className="text-green-400">${data.cost.toFixed(4)}</span>
                                  <span className="text-iron-500 ml-2">({data.requests})</span>
                                </div>
                              </div>
                            ))}
                        </div>
                      </div>
                    )}

                    {/* Usage Table */}
                    <div className="card-steel overflow-hidden">
                      <div className="max-h-[600px] overflow-auto">
                        <table className="w-full text-sm min-w-[600px]">
                          <thead className="bg-iron-800 sticky top-0">
                            <tr>
                              <th className="text-left p-3 text-iron-400 w-8"></th>
                              <th className="text-left p-3 text-iron-400">User</th>
                              <th className="text-left p-3 text-iron-400">Feature</th>
                              <th className="text-left p-3 text-iron-400">Date</th>
                              <th className="text-right p-3 text-iron-400">Tokens</th>
                              <th className="text-right p-3 text-iron-400">Cost</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filtered.slice(0, 100).map((usage) => {
                              const usageUser = users.find(u => u.uid === usage.userId)
                              const isExpanded = expandedUsage === usage.id
                              return (
                                <React.Fragment key={usage.id}>
                                  <tr 
                                    className={`border-t border-iron-800 cursor-pointer hover:bg-iron-800/50 transition-colors ${isExpanded ? 'bg-iron-800/30' : ''}`}
                                    onClick={() => setExpandedUsage(isExpanded ? null : usage.id)}
                                  >
                                    <td className="p-3 text-iron-500">
                                      <ChevronDown className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                    </td>
                                    <td className="p-3 text-iron-300">
                                      {usageUser?.displayName || usage.userId?.slice(0, 8)}
                                    </td>
                                    <td className="p-3">
                                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                                        usage.feature === 'ask-assistant' 
                                          ? 'bg-purple-500/20 text-purple-400'
                                          : usage.feature === 'generate-group-workout'
                                            ? 'bg-cyan-500/20 text-cyan-400'
                                            : usage.feature === 'form-check'
                                              ? 'bg-green-500/20 text-green-400'
                                              : 'bg-blue-500/20 text-blue-400'
                                      }`}>
                                        {usage.feature === 'generate-workout' ? 'Workout Gen'
                                          : usage.feature === 'generate-group-workout' ? 'Group Gen'
                                          : usage.feature === 'ask-assistant' ? 'AI Chat'
                                          : usage.feature === 'form-check' ? 'Form Check'
                                          : usage.feature || 'unknown'}
                                      </span>
                                    </td>
                                    <td className="p-3 text-iron-500">
                                      {usage.createdAt?.toDate && format(usage.createdAt.toDate(), 'MMM d, h:mm a')}
                                    </td>
                                    <td className="p-3 text-right text-iron-300">
                                      {usage.totalTokens?.toLocaleString()}
                                    </td>
                                    <td className="p-3 text-right text-green-400">
                                      ${(usage.estimatedCost || 0).toFixed(4)}
                                    </td>
                                  </tr>
                                  {isExpanded && (
                                    <tr className="border-t border-iron-800/50">
                                      <td colSpan={6} className="p-4 bg-iron-800/20">
                                        <div className="space-y-4 max-w-3xl">
                                          {/* User Message */}
                                          {usage.userMessage && (
                                            <div>
                                              <p className="text-xs text-iron-500 mb-1 font-medium">USER MESSAGE</p>
                                              <div className="bg-iron-800 rounded-lg p-3 text-iron-300 text-sm">
                                                {usage.userMessage}
                                              </div>
                                            </div>
                                          )}
                                          
                                          {/* Assistant Response */}
                                          {usage.assistantResponse && (
                                            <div>
                                              <p className="text-xs text-iron-500 mb-1 font-medium">ASSISTANT RESPONSE</p>
                                              <div className="bg-flame-500/10 border border-flame-500/20 rounded-lg p-3 text-iron-300 text-sm whitespace-pre-wrap">
                                                {usage.assistantResponse}
                                              </div>
                                            </div>
                                          )}
                                          
                                          {/* No message data */}
                                          {!usage.userMessage && !usage.assistantResponse && (
                                            <p className="text-iron-500 text-sm italic">
                                              No message data available (older request or different feature)
                                            </p>
                                          )}
                                          
                                          {/* Meta info */}
                                          <div className="flex gap-4 text-xs text-iron-500 pt-2 border-t border-iron-800">
                                            <span>Model: {usage.model || 'gpt-4o-mini'}</span>
                                            <span>Prompt: {usage.promptTokens?.toLocaleString()} tokens</span>
                                            <span>Completion: {usage.completionTokens?.toLocaleString()} tokens</span>
                                            {usage.responseTimeMs && <span>Response time: {usage.responseTimeMs}ms</span>}
                                          </div>
                                        </div>
                                      </td>
                                    </tr>
                                  )}
                                </React.Fragment>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )
              })()}
            </>
          )}
        </div>
      ) : null}

      {/* Settings Tab */}
      {activeTab === 'settings' && (
        <div className="max-w-2xl">
          <div className="card-steel p-6">
            <h2 className="text-xl font-display text-iron-100 mb-6 flex items-center gap-2">
              <Settings className="w-5 h-5 text-flame-500" />
              AI Workout Generation Settings
            </h2>

            <div className="space-y-6">
              {/* Pain Threshold Settings */}
              <div className="p-4 bg-iron-800/50 rounded-xl">
                <h3 className="font-medium text-iron-200 mb-4">Pain Detection Thresholds</h3>
                <p className="text-sm text-iron-500 mb-4">
                  Control when exercises are flagged for substitution based on pain history.
                </p>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm text-iron-400 mb-2">
                      Minimum Pain Level (1-10)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={aiSettings.painThresholdMin}
                      onChange={(e) => setAiSettings(prev => ({
                        ...prev,
                        painThresholdMin: parseInt(e.target.value) || 3
                      }))}
                      className="input-field w-full"
                    />
                    <p className="text-xs text-iron-600 mt-1">
                      Pain level that triggers a flag (currently: ≥{aiSettings.painThresholdMin})
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm text-iron-400 mb-2">
                      Recurring Pain Count
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={aiSettings.painThresholdCount}
                      onChange={(e) => setAiSettings(prev => ({
                        ...prev,
                        painThresholdCount: parseInt(e.target.value) || 2
                      }))}
                      className="input-field w-full"
                    />
                    <p className="text-xs text-iron-600 mt-1">
                      Times pain reported to trigger flag (currently: ≥{aiSettings.painThresholdCount})
                    </p>
                  </div>
                </div>

                <div className="mt-4 p-3 bg-iron-900/50 rounded-lg">
                  <p className="text-sm text-iron-400">
                    <strong className="text-iron-300">Current Logic:</strong> Flag exercise if pain ≥{aiSettings.painThresholdMin}/10 OR reported ≥{aiSettings.painThresholdCount} times
                  </p>
                </div>
              </div>

              {/* Default Model Setting */}
              <div className="p-4 bg-iron-800/50 rounded-xl">
                <h3 className="font-medium text-iron-200 mb-4">Default AI Model</h3>
                <p className="text-sm text-iron-500 mb-4">
                  Set the default model for AI workout generation.
                </p>

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setAiSettings(prev => ({ ...prev, defaultModel: 'standard' }))}
                    className={`flex-1 py-3 px-4 rounded-lg text-sm font-medium transition-colors ${
                      aiSettings.defaultModel === 'standard'
                        ? 'bg-flame-500 text-white'
                        : 'bg-iron-800 text-iron-400 hover:bg-iron-700'
                    }`}
                  >
                    <div className="font-semibold">Standard</div>
                    <div className="text-xs opacity-75 mt-1">GPT-6 Luna (~$0.001/workout)</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiSettings(prev => ({ ...prev, defaultModel: 'premium' }))}
                    className={`flex-1 py-3 px-4 rounded-lg text-sm font-medium transition-colors ${
                      aiSettings.defaultModel === 'premium'
                        ? 'bg-purple-500 text-white'
                        : 'bg-iron-800 text-iron-400 hover:bg-iron-700'
                    }`}
                  >
                    <div className="font-semibold">Premium</div>
                    <div className="text-xs opacity-75 mt-1">GPT-6.1 Terra (~$0.01/workout)</div>
                  </button>
                </div>
              </div>

              {/* Rate Limit Settings */}
              <div className="p-4 bg-iron-800/50 rounded-xl">
                <h3 className="font-medium text-iron-200 mb-4">Chat Rate Limits</h3>
                <p className="text-sm text-iron-500 mb-4">
                  Users can keep messaging after hitting the limit, but each message costs {aiSettings.overageCreditMultiplier}x credits.
                </p>

                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm text-iron-400 mb-1.5">Hourly Limit</label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={aiSettings.rateLimitHourly}
                      onChange={(e) => setAiSettings(prev => ({
                        ...prev,
                        rateLimitHourly: parseInt(e.target.value) || 8
                      }))}
                      className="input-field w-full"
                    />
                    <p className="text-[10px] text-iron-600 mt-1">msgs/hour</p>
                  </div>
                  <div>
                    <label className="block text-sm text-iron-400 mb-1.5">Daily Limit</label>
                    <input
                      type="number"
                      min="1"
                      max="500"
                      value={aiSettings.rateLimitDaily}
                      onChange={(e) => setAiSettings(prev => ({
                        ...prev,
                        rateLimitDaily: parseInt(e.target.value) || 25
                      }))}
                      className="input-field w-full"
                    />
                    <p className="text-[10px] text-iron-600 mt-1">msgs/day</p>
                  </div>
                  <div>
                    <label className="block text-sm text-iron-400 mb-1.5">Overage Multiplier</label>
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={aiSettings.overageCreditMultiplier}
                      onChange={(e) => setAiSettings(prev => ({
                        ...prev,
                        overageCreditMultiplier: parseInt(e.target.value) || 3
                      }))}
                      className="input-field w-full"
                    />
                    <p className="text-[10px] text-iron-600 mt-1">x credit cost</p>
                  </div>
                </div>

                <div className="mt-3 p-2 bg-iron-900/50 rounded-lg">
                  <p className="text-xs text-iron-500">
                    After {aiSettings.rateLimitHourly}/hr or {aiSettings.rateLimitDaily}/day, each message costs {aiSettings.overageCreditMultiplier} credits instead of 1
                  </p>
                </div>
              </div>

              {/* Save Button */}
              <div className="flex items-center justify-between pt-4 border-t border-iron-800">
                <div className="text-sm text-iron-500">
                  {settingsSaved && (
                    <span className="text-green-400 flex items-center gap-1">
                      <Check className="w-4 h-4" /> Settings saved!
                    </span>
                  )}
                </div>
                <button
                  onClick={saveSettings}
                  disabled={settingsSaving}
                  className="btn-primary flex items-center gap-2"
                >
                  {settingsSaving ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      Save Settings
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Dev Tools */}
          <div className="card-steel p-6 mt-6">
            <h2 className="text-xl font-display text-iron-100 mb-4 flex items-center gap-2">
              <Zap className="w-5 h-5 text-purple-500" />
              Dev Tools
            </h2>
            <div className="space-y-3">
              <div className="flex items-center justify-between p-3 bg-iron-800/50 rounded-lg">
                <div>
                  <p className="text-sm text-iron-200">Reset onboarding checklist</p>
                  <p className="text-xs text-iron-500">Clears claimed tasks so the checklist shows again on Today</p>
                </div>
                <button
                  onClick={async () => {
                    try {
                      const { updateDoc, doc } = await import('firebase/firestore')
                      const { db } = await import('../services/firebase')
                      await updateDoc(doc(db, 'users', user.uid), { onboardingChecklist: {} })
                      alert('Checklist reset! Go to Today to see it.')
                    } catch (e) { alert('Error: ' + e.message) }
                  }}
                  className="px-3 py-1.5 text-xs rounded-lg bg-purple-500/20 text-purple-400 border border-purple-500/30 hover:bg-purple-500/30 transition-colors"
                >
                  Reset
                </button>
              </div>
              <div className="flex items-center justify-between p-3 bg-iron-800/50 rounded-lg">
                <div>
                  <p className="text-sm text-iron-200">Preview login page</p>
                  <p className="text-xs text-iron-500">View the landing page without logging out</p>
                </div>
                <a
                  href="/login?preview"
                  className="px-3 py-1.5 text-xs rounded-lg bg-purple-500/20 text-purple-400 border border-purple-500/30 hover:bg-purple-500/30 transition-colors"
                >
                  Preview
                </a>
              </div>
              <div className="flex items-center justify-between p-3 bg-iron-800/50 rounded-lg">
                <div>
                  <p className="text-sm text-iron-200">Preview onboarding flow</p>
                  <p className="text-xs text-iron-500">View the new-user onboarding without resetting your profile</p>
                </div>
                <a
                  href="/onboarding?preview"
                  className="px-3 py-1.5 text-xs rounded-lg bg-purple-500/20 text-purple-400 border border-purple-500/30 hover:bg-purple-500/30 transition-colors"
                >
                  Preview
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Trainers Tab */}
      {activeTab === 'trainers' && (
        <div className="max-w-2xl space-y-6">
          {/* Pending Applications */}
          <div className="card-steel p-6">
            <h2 className="font-display text-lg text-iron-100 mb-4">Pending Applications</h2>
            {trainerAppsLoading ? (
              <div className="flex items-center gap-2 text-sm text-iron-500 py-4">
                <Loader2 className="w-4 h-4 animate-spin" />
                Loading applications...
              </div>
            ) : trainerApplications.length === 0 ? (
              <p className="text-sm text-iron-500 py-4">No pending applications.</p>
            ) : (
              <div className="space-y-3">
                {trainerApplications.map(app => (
                  <div key={app.id} className="p-4 bg-iron-800/50 rounded-xl border border-iron-700/50">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <p className="text-sm font-medium text-iron-200">{app.displayName || app.email}</p>
                        <p className="text-xs text-iron-500">{app.email}</p>
                      </div>
                      <span className="text-xs text-iron-600">
                        {app.createdAt?.toDate ? format(app.createdAt?.toDate?.(), 'MMM d') : ''}
                      </span>
                    </div>
                    {app.notes && (
                      <p className="text-sm text-iron-400 mb-3 p-2 bg-iron-900/50 rounded">{app.notes}</p>
                    )}
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleTrainerAppReview(app.id, 'approved')}
                        disabled={trainerActionLoading === app.id}
                        className="flex-1 py-2 bg-green-500/20 text-green-400 rounded-lg text-sm font-medium
                          hover:bg-green-500/30 transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
                      >
                        {trainerActionLoading === app.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        Approve
                      </button>
                      <button
                        onClick={() => handleTrainerAppReview(app.id, 'denied')}
                        disabled={trainerActionLoading === app.id}
                        className="flex-1 py-2 bg-red-500/10 text-red-400 rounded-lg text-sm font-medium
                          hover:bg-red-500/20 transition-colors disabled:opacity-50"
                      >
                        Deny
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Current Trainers */}
          <div className="card-steel p-6">
            <h2 className="font-display text-lg text-iron-100 mb-4">Active Trainers</h2>
            <div className="space-y-2">
              {users.filter(u => u.isTrainer || u.email === 'charltonuw@gmail.com').map(u => (
                <div key={u.id} className="flex items-center justify-between p-3 bg-iron-800/50 rounded-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-iron-700 flex items-center justify-center overflow-hidden">
                      {u.photoURL ? (
                        <img src={u.photoURL} alt="" className="w-8 h-8 rounded-full object-cover" />
                      ) : (
                        <Users className="w-4 h-4 text-iron-400" />
                      )}
                    </div>
                    <div>
                      <p className="text-sm text-iron-200">{u.displayName || u.email}</p>
                      <p className="text-xs text-iron-500">
                        {u.email === 'charltonuw@gmail.com' ? 'Admin (always trainer)' : 'Approved trainer'}
                      </p>
                    </div>
                  </div>
                  {u.email !== 'charltonuw@gmail.com' && (
                    <button
                      onClick={() => handleToggleTrainer(u.id, u.isTrainer)}
                      className="text-xs px-3 py-1 bg-red-500/10 text-red-400 rounded-lg hover:bg-red-500/20 transition-colors"
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
              {users.filter(u => u.isTrainer || u.email === 'charltonuw@gmail.com').length === 0 && (
                <p className="text-sm text-iron-500">No active trainers besides admin.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ═══════ FEEDBACK TAB ═══════ */}
      {activeTab === 'feedback' && (
        <div className="max-w-2xl space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg text-iron-100">User Feedback</h2>
            <button onClick={loadFeedback} className="text-xs text-iron-500 hover:text-iron-300 transition-colors">
              Refresh
            </button>
          </div>
          {feedbackLoading ? (
            <div className="flex items-center gap-2 text-sm text-iron-500 py-8">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading feedback...
            </div>
          ) : feedbackItems.length === 0 ? (
            <div className="card-steel p-8 text-center">
              <MessageCircle className="w-10 h-10 text-iron-700 mx-auto mb-2" />
              <p className="text-sm text-iron-500">No feedback yet.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {feedbackItems.map(fb => (
                <div key={fb.id} className={`card-steel p-4 border-l-2 ${
                  fb.category === 'bug' ? 'border-l-red-500' : fb.category === 'feature' ? 'border-l-blue-500' : 'border-l-flame-500'
                }`}>
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 text-[10px] uppercase tracking-wider rounded font-semibold ${
                        fb.category === 'bug' ? 'bg-red-500/15 text-red-400'
                        : fb.category === 'feature' ? 'bg-blue-500/15 text-blue-400'
                        : 'bg-flame-500/15 text-flame-400'
                      }`}>{fb.category}</span>
                      <span className="text-sm text-iron-300 font-medium">{fb.userName || 'Unknown'}</span>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="text-xs text-iron-600">
                        {fb.createdAt?.toDate ? format(fb.createdAt.toDate(), 'MMM d, h:mm a') : ''}
                      </span>
                      <select
                        value={fb.status || 'new'}
                        onChange={(e) => updateFeedbackStatus(fb.id, e.target.value)}
                        className="text-xs bg-iron-800 border border-iron-700 rounded px-1.5 py-0.5 text-iron-400"
                      >
                        <option value="new">New</option>
                        <option value="read">Read</option>
                        <option value="done">Done</option>
                      </select>
                    </div>
                  </div>
                  <p className="text-sm text-iron-300 whitespace-pre-wrap">{fb.message}</p>
                  <p className="text-[10px] text-iron-600 mt-1">{fb.userId}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ═══════ SOCIAL TAB ═══════ */}
      {activeTab === 'social' && (
        <div className="space-y-6">
          {/* Sub-tabs */}
          <div className="flex gap-1 border-b border-iron-800 pb-2">
            {['dashboard', 'queue', 'history', 'settings'].map(tab => (
              <button
                key={tab}
                onClick={() => setSocialSubTab(tab)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors capitalize ${
                  socialSubTab === tab
                    ? 'bg-iron-800 text-iron-100'
                    : 'text-iron-500 hover:text-iron-300'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {socialLoading ? (
            <div className="flex items-center gap-2 text-sm text-iron-500 py-8">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading social data...
            </div>
          ) : (
            <>
              {/* ── Dashboard ── */}
              {socialSubTab === 'dashboard' && socialStats && (
                <div className="space-y-6">
                  {/* Stats */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: 'Posts Today', value: socialStats.postsToday, color: 'text-flame-400' },
                      { label: 'Total Posted', value: socialStats.totalPosted, color: 'text-iron-100' },
                      { label: 'Queued', value: socialStats.queued, color: 'text-blue-400' },
                      { label: 'Failed', value: socialStats.failed, color: socialStats.failed > 0 ? 'text-red-400' : 'text-iron-500' },
                    ].map(s => (
                      <div key={s.label} className="card-steel p-4 text-center">
                        <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
                        <p className="text-xs text-iron-500 mt-1">{s.label}</p>
                      </div>
                    ))}
                  </div>

                  {/* Engagement */}
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { label: 'Impressions', value: socialStats.totalImpressions.toLocaleString() },
                      { label: 'Likes', value: socialStats.totalLikes.toLocaleString() },
                      { label: 'Retweets', value: socialStats.totalRetweets.toLocaleString() },
                    ].map(s => (
                      <div key={s.label} className="card-steel p-3 text-center">
                        <p className="text-lg font-semibold text-iron-200">{s.value}</p>
                        <p className="text-[10px] text-iron-500 mt-0.5">{s.label}</p>
                      </div>
                    ))}
                  </div>

                  {/* Status + Actions */}
                  <div className="card-steel p-4">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <div className={`w-2 h-2 rounded-full ${socialSettings?.enabled ? 'bg-green-400 animate-pulse' : 'bg-iron-600'}`} />
                          <span className="text-sm font-medium text-iron-200">
                            {socialSettings?.enabled ? 'Auto-posting active' : 'Auto-posting disabled'}
                          </span>
                        </div>
                        {socialSettings?.lastPostedAt && (
                          <p className="text-xs text-iron-500 mt-1 ml-4">
                            Last posted: {formatDistanceToNow(socialSettings.lastPostedAt.toDate(), { addSuffix: true })}
                          </p>
                        )}
                      </div>
                      <button
                        onClick={loadSocialData}
                        className="text-iron-500 hover:text-iron-300 transition-colors"
                      >
                        <RefreshCw className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={() => handleGenerateThread(false)}
                        disabled={socialGenerating}
                        className="btn-secondary text-sm flex items-center gap-1.5"
                      >
                        {socialGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                        Generate Thread
                      </button>
                      <button
                        onClick={() => handleGenerateThread(true)}
                        disabled={socialGenerating || socialPosting}
                        className="btn-primary text-sm flex items-center gap-1.5"
                      >
                        {socialPosting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                        Generate & Post Now
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ── Queue ── */}
              {socialSubTab === 'queue' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg text-iron-100">Queued Threads</h2>
                    <button onClick={loadSocialData} className="text-xs text-iron-500 hover:text-iron-300 transition-colors">Refresh</button>
                  </div>
                  {socialThreads.filter(t => t.status === 'queued').length === 0 ? (
                    <div className="card-steel p-8 text-center">
                      <Clock className="w-10 h-10 text-iron-700 mx-auto mb-2" />
                      <p className="text-sm text-iron-500">No threads in queue.</p>
                    </div>
                  ) : (
                    socialThreads.filter(t => t.status === 'queued').map(thread => (
                      <div key={thread.id} className="card-steel p-4">
                        <div className="flex items-start justify-between gap-3 mb-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 text-[10px] uppercase tracking-wider rounded font-semibold bg-blue-500/15 text-blue-400">
                              {TOPIC_LABELS[thread.topic] || thread.topic}
                            </span>
                            <span className={`px-2 py-0.5 text-[10px] uppercase tracking-wider rounded font-semibold ${
                              thread.contentType === 'education' ? 'bg-emerald-500/15 text-emerald-400'
                              : thread.contentType === 'promo' ? 'bg-flame-500/15 text-flame-400'
                              : 'bg-purple-500/15 text-purple-400'
                            }`}>{thread.contentType}</span>
                            <span className="text-xs text-iron-500">{thread.tweetCount} tweets</span>
                          </div>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <button
                              onClick={() => handlePostThread(thread.id)}
                              disabled={socialPosting === thread.id}
                              className="p-1.5 rounded-lg text-blue-400 hover:bg-blue-500/10 transition-colors"
                              title="Post now"
                            >
                              {socialPosting === thread.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                            </button>
                            <button
                              onClick={() => handleDeleteThread(thread.id)}
                              className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/10 transition-colors"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Preview toggle */}
                        <button
                          onClick={() => setExpandedThread(expandedThread === thread.id ? null : thread.id)}
                          className="text-xs text-iron-500 hover:text-iron-300 transition-colors mb-2"
                        >
                          {expandedThread === thread.id ? 'Hide preview' : 'Show preview'}
                        </button>

                        {expandedThread === thread.id && (
                          <div className="space-y-2 mt-2 border-t border-iron-800 pt-3">
                            {thread.tweets?.map((tweet, i) => (
                              <div key={i} className="flex gap-2">
                                <span className="text-[10px] text-iron-600 font-mono w-4 flex-shrink-0 mt-0.5">{i + 1}</span>
                                <p className="text-sm text-iron-300 leading-relaxed">{tweet.text}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* ── History ── */}
              {socialSubTab === 'history' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg text-iron-100">Post History</h2>
                    <button onClick={loadSocialData} className="text-xs text-iron-500 hover:text-iron-300 transition-colors">Refresh</button>
                  </div>
                  {socialThreads.filter(t => t.status === 'posted' || t.status === 'failed').length === 0 ? (
                    <div className="card-steel p-8 text-center">
                      <Share2 className="w-10 h-10 text-iron-700 mx-auto mb-2" />
                      <p className="text-sm text-iron-500">No posts yet.</p>
                    </div>
                  ) : (
                    socialThreads
                      .filter(t => t.status === 'posted' || t.status === 'failed')
                      .map(thread => (
                        <div key={thread.id} className={`card-steel p-4 ${thread.status === 'failed' ? 'border-l-2 border-l-red-500' : ''}`}>
                          <div className="flex items-start justify-between gap-3 mb-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`px-2 py-0.5 text-[10px] uppercase tracking-wider rounded font-semibold ${
                                thread.status === 'failed' ? 'bg-red-500/15 text-red-400' : 'bg-green-500/15 text-green-400'
                              }`}>{thread.status}</span>
                              <span className="px-2 py-0.5 text-[10px] uppercase tracking-wider rounded font-semibold bg-blue-500/15 text-blue-400">
                                {TOPIC_LABELS[thread.topic] || thread.topic}
                              </span>
                              <span className="text-xs text-iron-500">{thread.tweetCount} tweets</span>
                            </div>
                            <div className="flex items-center gap-1 flex-shrink-0">
                              {thread.threadUrl && (
                                <a
                                  href={thread.threadUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1.5 rounded-lg text-iron-400 hover:text-iron-200 hover:bg-iron-800 transition-colors"
                                  title="View on X"
                                >
                                  <ExternalLink className="w-4 h-4" />
                                </a>
                              )}
                              {thread.status === 'failed' && (
                                <button
                                  onClick={() => handleRetryThread(thread.id)}
                                  className="p-1.5 rounded-lg text-blue-400 hover:bg-blue-500/10 transition-colors"
                                  title="Retry"
                                >
                                  <RefreshCw className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>

                          {thread.error && (
                            <p className="text-xs text-red-400 mb-2">{thread.error}</p>
                          )}

                          <div className="flex items-center gap-3 text-xs text-iron-500">
                            {thread.postedAt?.toDate && (
                              <span>{format(thread.postedAt.toDate(), 'MMM d, h:mm a')}</span>
                            )}
                            {thread.impressions > 0 && <span>{thread.impressions.toLocaleString()} views</span>}
                            {thread.likes > 0 && <span>{thread.likes} likes</span>}
                            {thread.retweets > 0 && <span>{thread.retweets} RTs</span>}
                          </div>

                          {/* Preview toggle */}
                          <button
                            onClick={() => setExpandedThread(expandedThread === thread.id ? null : thread.id)}
                            className="text-xs text-iron-500 hover:text-iron-300 transition-colors mt-2"
                          >
                            {expandedThread === thread.id ? 'Hide' : 'Show thread'}
                          </button>

                          {expandedThread === thread.id && (
                            <div className="space-y-2 mt-2 border-t border-iron-800 pt-3">
                              {thread.tweets?.map((tweet, i) => (
                                <div key={i} className="flex gap-2">
                                  <span className="text-[10px] text-iron-600 font-mono w-4 flex-shrink-0 mt-0.5">{i + 1}</span>
                                  <p className="text-sm text-iron-300 leading-relaxed">{tweet.text}</p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))
                  )}
                </div>
              )}

              {/* ── Settings ── */}
              {socialSubTab === 'settings' && socialSettings && (
                <div className="max-w-lg space-y-6">
                  {/* Master toggle */}
                  <div className="card-steel p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-semibold text-iron-100">Auto-posting</h3>
                        <p className="text-xs text-iron-500 mt-0.5">Automatically generate and post threads on schedule</p>
                      </div>
                      <button
                        onClick={() => setSocialSettings(prev => ({ ...prev, enabled: !prev.enabled }))}
                        className={`relative w-11 h-6 rounded-full transition-colors ${
                          socialSettings.enabled ? 'bg-flame-500' : 'bg-iron-700'
                        }`}
                      >
                        <div className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${
                          socialSettings.enabled ? 'translate-x-5' : 'translate-x-0'
                        }`} />
                      </button>
                    </div>
                  </div>

                  {/* Frequency */}
                  <div className="card-steel p-4">
                    <h3 className="text-sm font-semibold text-iron-100 mb-3">Posting Frequency</h3>
                    <div className="grid grid-cols-4 gap-2">
                      {[6, 8, 12, 24].map(h => (
                        <button
                          key={h}
                          onClick={() => setSocialSettings(prev => ({ ...prev, frequencyHours: h }))}
                          className={`py-2 px-3 rounded-lg text-sm font-medium transition-colors ${
                            socialSettings.frequencyHours === h
                              ? 'bg-flame-500 text-white'
                              : 'bg-iron-800 text-iron-400 hover:bg-iron-700'
                          }`}
                        >
                          {h}h
                        </button>
                      ))}
                    </div>
                    <p className="text-xs text-iron-500 mt-2">
                      ~{Math.round(24 / (socialSettings.frequencyHours || 12))} posts per day
                    </p>
                  </div>

                  {/* Topic weights */}
                  <div className="card-steel p-4">
                    <h3 className="text-sm font-semibold text-iron-100 mb-3">Topic Weights</h3>
                    <p className="text-xs text-iron-500 mb-3">Higher weight = more likely to be selected. Recent topics are auto-avoided.</p>
                    <div className="space-y-2">
                      {Object.entries(TOPIC_LABELS).map(([key, label]) => (
                        <div key={key} className="flex items-center gap-3">
                          <span className="text-sm text-iron-300 w-32 flex-shrink-0">{label}</span>
                          <input
                            type="range"
                            min="0"
                            max="30"
                            value={socialSettings.topicWeights?.[key] || 0}
                            onChange={(e) => setSocialSettings(prev => ({
                              ...prev,
                              topicWeights: { ...prev.topicWeights, [key]: parseInt(e.target.value) }
                            }))}
                            className="flex-1 accent-flame-500"
                          />
                          <span className="text-xs text-iron-500 w-6 text-right">{socialSettings.topicWeights?.[key] || 0}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Content type mix */}
                  <div className="card-steel p-4">
                    <h3 className="text-sm font-semibold text-iron-100 mb-3">Content Type Mix (%)</h3>
                    <div className="space-y-2">
                      {[
                        { key: 'education', label: 'Education', desc: 'Pure fitness tips, no app mention' },
                        { key: 'promo', label: 'Promo', desc: 'Tips + subtle BenchOnly plug in last tweet' },
                        { key: 'engagement', label: 'Engagement', desc: 'Hot takes, debate starters, viral hooks' },
                      ].map(ct => (
                        <div key={ct.key} className="flex items-center gap-3">
                          <div className="w-28 flex-shrink-0">
                            <span className="text-sm text-iron-300">{ct.label}</span>
                            <p className="text-[10px] text-iron-600 leading-tight">{ct.desc}</p>
                          </div>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={socialSettings.contentTypeMix?.[ct.key] || 0}
                            onChange={(e) => setSocialSettings(prev => ({
                              ...prev,
                              contentTypeMix: { ...prev.contentTypeMix, [ct.key]: parseInt(e.target.value) || 0 }
                            }))}
                            className="input-field w-20 text-center"
                          />
                          <span className="text-xs text-iron-500">%</span>
                        </div>
                      ))}
                      {(() => {
                        const total = Object.values(socialSettings.contentTypeMix || {}).reduce((s, v) => s + v, 0)
                        return total !== 100 && (
                          <p className="text-xs text-amber-400 mt-1">Total: {total}% (should be 100%)</p>
                        )
                      })()}
                    </div>
                  </div>

                  {/* Thread length */}
                  <div className="card-steel p-4">
                    <h3 className="text-sm font-semibold text-iron-100 mb-3">Thread Length</h3>
                    <div className="flex items-center gap-3">
                      <span className="text-sm text-iron-400">Min</span>
                      <input
                        type="number"
                        min="3"
                        max="10"
                        value={socialSettings.threadLength?.min || 4}
                        onChange={(e) => setSocialSettings(prev => ({
                          ...prev,
                          threadLength: { ...prev.threadLength, min: parseInt(e.target.value) || 4 }
                        }))}
                        className="input-field w-16 text-center"
                      />
                      <span className="text-sm text-iron-400">Max</span>
                      <input
                        type="number"
                        min="3"
                        max="15"
                        value={socialSettings.threadLength?.max || 8}
                        onChange={(e) => setSocialSettings(prev => ({
                          ...prev,
                          threadLength: { ...prev.threadLength, max: parseInt(e.target.value) || 8 }
                        }))}
                        className="input-field w-16 text-center"
                      />
                      <span className="text-sm text-iron-500">tweets</span>
                    </div>
                  </div>

                  {/* Save */}
                  <button
                    onClick={handleSaveSocialSettings}
                    disabled={socialSettingsSaving}
                    className="btn-primary w-full flex items-center justify-center gap-2"
                  >
                    {socialSettingsSaving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : socialSettingsSaved ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    {socialSettingsSaved ? 'Saved!' : 'Save Settings'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Goal Modal */}
      {showGoalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div 
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setShowGoalModal(false)}
          />
          <div className="relative bg-iron-900 border border-iron-700 rounded-2xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setShowGoalModal(false)}
              className="absolute top-4 right-4 text-iron-500 hover:text-iron-300"
            >
              <X className="w-5 h-5" />
            </button>
            
            <h2 className="text-xl font-display text-iron-100 mb-2">
              {editingGoal ? 'Edit' : 'Create'} Goal for {impersonating?.displayName}
            </h2>
            <p className="text-sm text-iron-500 mb-6">
              {editingGoal ? 'Update this goal' : 'This goal will be added to the user\'s account'}
            </p>
            
            <form onSubmit={handleCreateGoal} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-iron-400 mb-2">Exercise *</label>
                <select
                  value={goalForm.lift}
                  onChange={(e) => setGoalForm(prev => ({ ...prev, lift: e.target.value }))}
                  className="input-field w-full"
                  required
                >
                  <option value="">Select an exercise</option>
                  {COMMON_LIFTS.map(lift => (
                    <option key={lift} value={lift}>{lift}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-iron-400 mb-2">Goal Type</label>
                <div className="grid grid-cols-3 gap-2">
                  {Object.entries(METRIC_LABELS).map(([key, { label }]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setGoalForm(prev => ({ ...prev, metricType: key }))}
                      className={`py-2 px-3 rounded-lg text-sm font-medium transition-colors ${
                        goalForm.metricType === key
                          ? 'bg-flame-500 text-white'
                          : 'bg-iron-800 text-iron-400 hover:bg-iron-700'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-iron-400 mb-2">
                  Current {METRIC_LABELS[goalForm.metricType].label} ({METRIC_LABELS[goalForm.metricType].unit})
                </label>
                <input
                  type="number"
                  value={goalForm.currentValue}
                  onChange={(e) => setGoalForm(prev => ({ ...prev, currentValue: e.target.value }))}
                  className="input-field w-full"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-iron-400 mb-2">
                  Target {METRIC_LABELS[goalForm.metricType].label} ({METRIC_LABELS[goalForm.metricType].unit}) *
                </label>
                <input
                  type="number"
                  value={goalForm.targetValue}
                  onChange={(e) => setGoalForm(prev => ({ ...prev, targetValue: e.target.value }))}
                  className="input-field w-full"
                  required
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-iron-400 mb-2">Target Date *</label>
                <input
                  type="date"
                  value={goalForm.targetDate}
                  onChange={(e) => setGoalForm(prev => ({ ...prev, targetDate: e.target.value }))}
                  className="input-field w-full"
                  min={new Date().toISOString().split('T')[0]}
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-iron-400 mb-2">Notes (optional)</label>
                <input
                  type="text"
                  value={goalForm.notes}
                  onChange={(e) => setGoalForm(prev => ({ ...prev, notes: e.target.value }))}
                  placeholder="e.g., with pause, 20lb vest"
                  className="input-field w-full"
                />
              </div>
              
              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setShowGoalModal(false)}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!goalForm.lift || !goalForm.targetValue || !goalForm.targetDate}
                  className="btn-primary flex-1"
                >
                  Create Goal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}