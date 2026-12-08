import { useState } from 'react'
import {BrowserRouter, Routes, Route, Link, useLocation} from 'react-router-dom'
import Dashboard from './pages/Dashboard'
import Clients from './pages/Clients'
import ClientDetail from './pages/ClientDetail'
import Tasks from './pages/Tasks'
import FollowUps from './pages/FollowUps'
import News from './pages/News'
import Projects from './pages/Projects'
import ProjectDetail from './pages/ProjectDetail'
import { initialProjects } from './data/projects'
import type { Project } from './data/projects'
import Contacts from './pages/Contacts'
import Documents from './pages/Documents'
import Activity from './pages/Activity'
import Settings from './pages/Settings'
import Login from './pages/Login'
import { AuthProvider, useAuth } from './auth/AuthContext'
import './App.css'


function TopBar() {
  const location = useLocation()

  const pageNames: Record<string, string> = {
    '/': 'Dashboard',
    '/clients': 'Clients',
    '/tasks': 'Tasks',
    '/follow-ups': 'Follow-ups',
    '/news': 'News',
    '/projects': 'Projects',
    '/contacts': 'Contacts',
    '/documents': 'Documents',
    '/activity': 'Activity',
    '/settings': 'Settings',
  }

  let pageName = pageNames[location.pathname] || 'Atlas'

  // /projects/3 and /clients/3 aren't in the list above
  if (location.pathname.startsWith('/projects/')) {
    pageName = 'Projects'
  } else if (location.pathname.startsWith('/clients/')) {
    pageName = 'Client'
  }

  return (
    <div className="top-bar">
      <h2>{pageName}</h2>

      <div className="search-bar">
        <span>🔍</span>

        <input
          type="text"
          placeholder="Search clients, contacts, tasks..."
        />

        <button>Search</button>
      </div>
    </div>
  )
}


// The signed-in part of the app. Shown only after login (see App below).
function Workspace() {
  const { user, signOut } = useAuth()

  // Projects live here, above the routes, so the Projects page and the
  // project detail page share the same list (and new projects survive navigating).
  const [projects, setProjects] = useState<Project[]>(initialProjects)

  function handleAddProject(newProject: Project) {
    setProjects([...projects, newProject])
  }

  return (
    <BrowserRouter>
      <div className="app">

        <aside className="sidebar">
          <h1>Atlas</h1>

          <nav>
            <h4>Main</h4>

            <Link to="/">Dashboard</Link>
            <Link to="/clients">Clients</Link>
            <Link to="/tasks">Tasks</Link>
            <Link to="/follow-ups">Follow-ups</Link>
            <Link to="/news">News</Link>
            <h4>Work</h4>

            <Link to="/projects">Projects</Link>
            <Link to="/contacts">Contacts</Link>
            <Link to="/documents">Documents</Link>

            <h4>Other</h4>

            <Link to="/activity">Activity</Link>
            <Link to="/settings">Settings</Link>
          </nav>

          <div className="sidebar-user">
            <div className="sidebar-user-name">{user?.name}</div>
            <div className="sidebar-user-email">{user?.email}</div>
            <button className="sign-out-button" onClick={signOut}>Sign out</button>
          </div>
        </aside>


        <main className="main-content">

          <TopBar />

          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/clients" element={<Clients />} />
            <Route path="/clients/:clientId" element={<ClientDetail />} />
            <Route path="/tasks" element={<Tasks />} />
            <Route path="/follow-ups" element={<FollowUps />} />
            <Route path="/news" element={<News />} />
            <Route path="/projects" element={<Projects projects={projects} onAddProject={handleAddProject} />} />
            <Route path="/projects/:projectId" element={<ProjectDetail projects={projects} />} />
            <Route path="/contacts" element={<Contacts />} />
            <Route path="/documents" element={<Documents />} />
            <Route path="/activity" element={<Activity />} />
            <Route path="/settings" element={<Settings />} />
          </Routes>

        </main>

      </div>
    </BrowserRouter>
  )
}

// ATL-1: nothing in the workspace is reachable without signing in.
function AuthGate() {
  const { user, checking } = useAuth()

  if (checking) {
    return <div className="login-page"><p className="login-subtitle">Loading…</p></div>
  }

  return user ? <Workspace /> : <Login />
}

function App() {
  return (
    <AuthProvider>
      <AuthGate />
    </AuthProvider>
  )
}

export default App