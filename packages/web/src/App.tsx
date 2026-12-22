import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from '@/lib/auth'
import Layout from '@/components/layout/Layout'
import Login from '@/pages/Login'
import Dashboard from '@/pages/Dashboard'
import Import from '@/pages/Import'
import Contacts from '@/pages/Contacts'
import Campaigns from '@/pages/Campaigns'
import NewBulkCampaign from '@/pages/NewBulkCampaign'
import CampaignDetail from '@/pages/CampaignDetail'
import Agents from '@/pages/Agents'
import Warmer from '@/pages/Warmer'
import Responses from '@/pages/Responses'
import NewReply from '@/pages/NewReply'
import Export from '@/pages/Export'
import Settings from '@/pages/Settings'

export default function App() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">
        Loading…
      </div>
    )
  }

  if (!user) return <Login />

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="import" element={<Import />} />
        <Route path="contacts" element={<Contacts />} />
        <Route path="campaigns" element={<Campaigns />} />
        <Route path="campaigns/new" element={<Navigate to="/campaigns/new-bulk" replace />} />
        <Route path="campaigns/new-bulk" element={<NewBulkCampaign />} />
        <Route path="campaigns/:id" element={<CampaignDetail />} />
        <Route path="agents"    element={<Agents />} />
        <Route path="warmer"    element={<Warmer />} />
        <Route path="responses" element={<Responses />} />
        <Route path="replies/new" element={<NewReply />} />
        <Route path="export"    element={<Export />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
