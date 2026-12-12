import React from 'react'
import { Routes, Route } from 'react-router-dom'
import Layout from './components/Layout'
import Home from './pages/Home'
import Resources from './pages/Resources'
import ResourceDetail from './pages/ResourceDetail'
import Wanted from './pages/Wanted'
import Links from './pages/Links'
import LinksDetail from './pages/LinksDetail'
import WantedDetail from './pages/WantedDetail'
import Tasks from './pages/Tasks'
import Vip from './pages/Vip'
import Profile from './pages/Profile'
import Publish from './pages/Publish'
import LinkWrite from './pages/LinkWrite'
import Login from './pages/Login'
import Notifications from './pages/Notifications'
import NotificationDetail from './pages/NotificationDetail'
import AdminLayout from './pages/admin/AdminLayout'
import Dashboard from './pages/admin/Dashboard'
import Users from './pages/admin/Users'
import VipGrants from './pages/admin/VipGrants'
import AdminResources from './pages/admin/Resources'
import AdminRequests from './pages/admin/Requests'
import Reports from './pages/admin/Reports'
import AuditLogs from './pages/admin/AuditLogs'
import AdminNotifications from './pages/admin/Notifications'

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/resources" element={<Resources />} />
        <Route path="/resources/:id" element={<ResourceDetail />} />
        <Route path="/wanted" element={<Wanted />} />
        <Route path="/wanted/:id" element={<WantedDetail />} />
        <Route path="/links" element={<Links />} />
        <Route path="/links/write" element={<LinkWrite />} />
        <Route path="/links/:id" element={<LinksDetail />} />
        <Route path="/tasks" element={<Tasks />} />
        <Route path="/vip" element={<Vip />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/publish" element={<Publish />} />
        <Route path="/login" element={<Login />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/notifications/:id" element={<NotificationDetail />} />
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="users" element={<Users />} />
          <Route path="vip" element={<VipGrants />} />
          <Route path="resources" element={<AdminResources />} />
          <Route path="requests" element={<AdminRequests />} />
          <Route path="reports" element={<Reports />} />
          <Route path="audit" element={<AuditLogs />} />
          <Route path="notifications" element={<AdminNotifications />} />
        </Route>
        <Route path="*" element={<Home />} />
      </Routes>
    </Layout>
  )
}
