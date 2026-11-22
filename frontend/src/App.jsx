import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { QRCodeSVG } from 'qrcode.react';
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, Building2, CalendarDays,
  CarFront, Check, ChevronDown, ChevronRight, CircleHelp, Clock3, DoorOpen,
  Download, FileClock, FileText, Fingerprint, Home, LayoutDashboard, LogOut,
  Menu, MoreHorizontal, Plus, QrCode, Search, Settings, Shield, ShieldCheck,
  SlidersHorizontal, Users, UserRound, UserRoundCheck, X, ScanLine, KeyRound,
  CheckCircle2, AlertCircle, XCircle, MapPin, Smartphone, ClipboardList,
  Camera, CameraOff, Car, Clock, ShieldAlert, RefreshCw, SearchCheck,
  CalendarClock, BadgeCheck, Info, MessageCircle, Mail, Copy, ExternalLink, UserCheck, Send, Eye
} from 'lucide-react';

const portalNavigation = {
  admin: [
    { title: 'WORKSPACE', items: [
      { label: 'Overview', path: '/admin', icon: LayoutDashboard },
      { label: 'Visitor applications', path: '/admin/applications', icon: ClipboardList },
      { label: 'Invite a visitor', path: '/admin/invitations', icon: Send },
      { label: 'Current visitors', path: '/admin/current-visitors', icon: Users, count: '08' },
      { label: 'Visit history', path: '/admin/history', icon: FileClock },
    ]},
    { title: 'PEOPLE & ORGANISATION', items: [
      { label: 'People & organisation', path: '/admin/people', icon: UserRoundCheck },
      { label: 'Vehicles', path: '/admin/vehicles', icon: CarFront },
      { label: 'Departments & locations', path: '/admin/structure', icon: Building2 },
    ]},
    { title: 'INSIGHTS & CONFIGURATION', items: [
      { label: 'Reports', path: '/admin/reports', icon: FileText },
      { label: 'Roles & permissions', path: '/admin/permissions', icon: ShieldCheck },
      { label: 'Settings', path: '/admin/settings', icon: Settings },
    ]},
  ],
  resident: [
    { title: 'MY HOME', items: [
      { label: 'Overview', path: '/resident', icon: LayoutDashboard },
      { label: 'Visitor requests', path: '/resident/requests', icon: ClipboardList },
      { label: 'My invitations', path: '/resident/invitations', icon: Plus },
      { label: 'Visitors currently here', path: '/resident/current-visitors', icon: Users },
      { label: 'Visit history', path: '/resident/history', icon: FileClock },
    ]},
    { title: 'HOUSEHOLD', items: [
      { label: 'Household members', path: '/resident/household', icon: Home },
      { label: 'My profile', path: '/resident/profile', icon: UserRound },
    ]},
  ],
  employee: [
    { title: 'MY WORKSPACE', items: [
      { label: 'Overview', path: '/employee', icon: LayoutDashboard },
      { label: 'Visitor requests', path: '/employee/requests', icon: ClipboardList },
      { label: 'Invite a visitor', path: '/employee/invitations', icon: Plus },
      { label: 'Expected visitors', path: '/employee/expected', icon: Users },
      { label: 'Visit history', path: '/employee/history', icon: FileClock },
    ]},
    { title: 'MY WORK DETAILS', items: [
      { label: 'Department', path: '/employee/department', icon: Building2 },
      { label: 'My profile', path: '/employee/profile', icon: UserRound },
    ]},
  ],
  security: [
    { title: 'GATE OPERATIONS', items: [
      { label: 'Gate overview', path: '/security', icon: LayoutDashboard },
      { label: 'QR scanner', path: '/security/scanner', icon: ScanLine },
      { label: 'Access PIN', path: '/security/pin', icon: KeyRound },
      { label: 'Current visitors', path: '/security/current-visitors', icon: Users },
      { label: 'Gate movement log', path: '/security/history', icon: FileClock },
    ]},
  ],
  reception: [
    { title: 'FRONT DESK', items: [
      { label: 'Reception overview', path: '/reception', icon: LayoutDashboard },
      { label: 'Register walk-in', path: '/reception/register', icon: Plus },
      { label: 'Find application', path: '/reception/lookup', icon: Search },
      { label: 'QR code scanner', path: '/reception/scanner', icon: ScanLine },
      { label: 'Access PIN', path: '/reception/pin', icon: KeyRound },
      { label: 'Current visitors', path: '/reception/current-visitors', icon: Users },
      { label: 'Host responses', path: '/reception/pending', icon: MessageCircle },
      { label: 'Reception log', path: '/reception/history', icon: FileClock },
    ]},
  ],
  visitor: [
    { title: 'VISITOR SERVICES', items: [
      { label: 'Welcome', path: '/visitor', icon: Home },
      { label: 'Apply to visit', path: '/visitor/apply', icon: ClipboardList },
      { label: 'Check application status', path: '/visitor/status', icon: SearchCheck },
      { label: 'My access passes', path: '/visitor/passes', icon: QrCode },
    ]},
  ],
  superAdmin: [
    { title: 'PLATFORM', items: [
      { label: 'Platform overview', path: '/super-admin', icon: LayoutDashboard },
      { label: 'Organisations', path: '/super-admin/organisations', icon: Building2 },
      { label: 'Subscriptions', path: '/super-admin/subscriptions', icon: ClipboardList },
      { label: 'Platform users', path: '/super-admin/users', icon: Users },
      { label: 'Revenue & analytics', path: '/super-admin/analytics', icon: Activity },
      { label: 'Platform settings', path: '/super-admin/settings', icon: Settings },
    ]},
  ],
};

const portalMeta = {
  admin: { organisation: 'Greenfield Estate', organisationType: 'Residential estate', user: 'Olaitan Abidemi', role: 'Organisation admin', initials: 'OA' },
  resident: { organisation: 'Greenfield Estate', organisationType: 'Residential estate', user: 'Mrs. Adeola', role: 'Resident', initials: 'MA' },
  employee: { organisation: 'ABC Technologies', organisationType: 'Corporate organisation', user: 'Olaitan Abidemi', role: 'Employee', initials: 'OA' },
  security: { organisation: 'Greenfield Estate', organisationType: 'Residential estate', user: 'Samuel Okafor', role: 'Security officer', initials: 'SO' },
  reception: { organisation: 'Greenfield Estate', organisationType: 'Residential estate', user: 'Aisha Musa', role: 'Receptionist', initials: 'AM' },
  visitor: { organisation: 'Greenfield Estate', organisationType: 'Visitor services', user: 'Guest access', role: 'Visitor', initials: 'V' },
  superAdmin: { organisation: 'VisitorsMS Platform', organisationType: 'Platform administration', user: 'Platform owner', role: 'Super Admin', initials: 'SA' },
};


const activities = [
  { initials: 'JM', name: 'James Miller', host: 'Mrs. Adeola — Block A, 12', time: '09:42 AM', status: 'Checked in', vehicle: 'LAG-482-KJ', color: 'green' },
  { initials: 'AO', name: 'Amina Okafor', host: 'Mr. Bello — Block C, 04', time: '09:18 AM', status: 'Awaiting approval', vehicle: 'On foot', color: 'amber' },
  { initials: 'DO', name: 'David Ojo', host: 'T. Williams — Admin Office', time: '08:56 AM', status: 'Checked out', vehicle: 'LND-219-AB', color: 'gray' },
  { initials: 'FN', name: 'Fatima Nwosu', host: 'Dr. Hassan — Block B, 08', time: '08:31 AM', status: 'Checked in', vehicle: 'KJA-102-DC', color: 'green' },
];

function Brand({ compact = false }) {
  return <div className={`brand ${compact ? 'brand-compact' : ''}`}>
    <div className="brand-mark"><Shield size={23} strokeWidth={2.1}/><UserRound className="brand-person" size={11} strokeWidth={2.8}/></div>
    {!compact && <div className="brand-copy"><strong>Visitors<span>MS</span></strong><small>MANAGEMENT PLATFORM</small></div>}
  </div>;
}

function Sidebar({ mobileOpen, setMobileOpen, portal }) {
  const groups = portalNavigation[portal] || portalNavigation.admin;
  const meta = portalMeta[portal] || portalMeta.admin;
  return <>
    {mobileOpen && <button className="mobile-scrim" aria-label="Close menu" onClick={() => setMobileOpen(false)} />}
    <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
      <div className="sidebar-top"><Brand/><button className="icon-button sidebar-close" onClick={() => setMobileOpen(false)}><X size={19}/></button></div>
      <div className="workspace-switcher">
        <div className="workspace-avatar"><Building2 size={18}/></div>
        <div className="workspace-copy"><strong>{meta.organisation}</strong><small>{meta.organisationType}</small></div>
        <ChevronDown size={15} className="muted-icon"/>
      </div>
      <nav className="side-nav">
        {groups.map(group => <div className="nav-group" key={group.title}>
          <div className="nav-heading">{group.title}</div>
          {group.items.map(item => <NavLink key={item.path} to={item.path} end={item.path === `/${portal}` || item.path === '/admin'} onClick={() => setMobileOpen(false)} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <item.icon size={18} strokeWidth={1.85}/><span>{item.label}</span>{item.count && <small className="nav-count">{item.count}</small>}
          </NavLink>)}
        </div>)}
      </nav>
      <div className="sidebar-bottom">
        {portal !== 'visitor' && <div className="help-card"><div className="help-icon"><CircleHelp size={17}/></div><strong>Need a hand?</strong><p>Visit our help centre for guidance.</p><button className="help-link">Get support <ChevronRight size={14}/></button></div>}
        <div className="profile-row"><div className="profile-avatar">{meta.initials}</div><div className="profile-copy"><strong>{meta.user}</strong><small>{meta.role}</small></div><MoreHorizontal size={19} className="muted-icon"/></div>
      </div>
    </aside>
  </>;
}


function Header({ onMenu, title, user, onLogout }) {
  const initials = String(user?.fullName || 'Admin').split(' ').filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  return <header className="topbar">
    <div className="topbar-left"><button className="icon-button menu-toggle" onClick={onMenu}><Menu size={21}/></button><div className="breadcrumb">Workspace <ChevronRight size={14}/> <strong>{title}</strong></div></div>
    <div className="topbar-right"><div className="topbar-date"><CalendarDays size={15}/> VisitorsMS</div><button className="icon-button notification-button" aria-label="Notifications"><Bell size={19}/><i/></button><div className="topbar-divider"/><div className="mini-profile" title={user?.fullName || user?.email}>{initials || 'AD'}</div>{user && <button className="vms-logout-button" onClick={onLogout} title="Sign out"><LogOut size={15}/> <span>Sign out</span></button>}</div>
  </header>;
}

function PageTitle({ eyebrow, title, description, action }) {
  return <div className="page-title-row"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function StatCard({ label, value, note, trend, icon: Icon, tone = 'purple' }) {
  return <div className="stat-card"><div className="stat-top"><span>{label}</span><div className={`stat-icon ${tone}`}><Icon size={19}/></div></div><div className="stat-value">{value}</div><div className="stat-bottom"><span className={`trend ${trend === 'down' ? 'trend-down' : ''}`}><ArrowUpRight size={14}/>{note}</span><span className="stat-period">vs. last week</span></div></div>;
}

function Status({ children }) {
  const cls = children === 'Checked in' ? 'status-green' : children === 'Awaiting approval' ? 'status-amber' : children === 'Checked out' ? 'status-gray' : 'status-purple';
  return <span className={`status ${cls}`}><i/>{children}</span>;
}

const VMS_API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api').replace(/\/$/, '');
const VMS_TOKEN_KEY = 'visitorsms_access_token';

// Resolve the signed-in user's portal from the role returned by /auth/login and /auth/me.
function getHomePathForRole(role) {
  const roleHomePaths = {
    super_admin: '/super-admin',
    tenant_admin: '/admin',
    resident: '/resident',
    employee: '/employee',
    receptionist: '/reception',
    security: '/security',
  };
  return roleHomePaths[String(role || '').trim().toLowerCase()] || '/login';
}

async function vmsApi(path, options = {}) {
  const token = sessionStorage.getItem(VMS_TOKEN_KEY);
  const isMultipart = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const response = await fetch(`${VMS_API_BASE}${path}`, {
    ...options,
    headers: { ...(!isMultipart ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`);
  return payload;
}

function formatDashboardTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function Dashboard() {
  const [query, setQuery] = useState('');
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const loadApplications = async () => {
    setLoading(true); setError('');
    try {
      const payload = await vmsApi('/applications');
      setApplications(Array.isArray(payload.applications) ? payload.applications : []);
    } catch (err) { setError(err.message || 'Unable to load visitor applications.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { loadApplications(); }, []);
  const todayKey = new Date().toLocaleDateString('en-CA');
  const todayApplications = applications.filter(item => {
    if (!item.expectedArrival) return false;
    const date = new Date(item.expectedArrival);
    return !Number.isNaN(date.getTime()) && date.toLocaleDateString('en-CA') === todayKey;
  });
  const currentlyInside = applications.filter(item => item.visitStatus === 'checked_in').length;
  const awaitingApproval = applications.filter(item => ['pending','more_info'].includes(item.approvalStatus)).length;
  const vehiclesRegistered = applications.filter(item => Boolean(item.vehiclePlate)).length;
  const filtered = applications.filter(item => `${item.visitorName || ''} ${item.hostName || ''} ${item.vehiclePlate || ''} ${item.reference || ''}`.toLowerCase().includes(query.toLowerCase())).slice(0, 8);
  const statusLabel = item => item.visitStatus === 'checked_in' ? 'Checked in' : item.visitStatus === 'checked_out' ? 'Checked out' : ['pending','more_info'].includes(item.approvalStatus) ? 'Awaiting approval' : item.approvalStatus === 'rejected' ? 'Rejected' : 'Approved';
  return <div className="page-content">
    <PageTitle eyebrow={new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()} title="Organisation overview" description="Live visitor application data from your organisation." action={<button className="button button-primary" onClick={loadApplications}><RefreshCw size={16}/> Refresh data</button>}/>
    <div className="welcome-strip"><div className="welcome-symbol"><ShieldCheck size={22}/></div><div><strong>Your visitor programme is connected.</strong><p>These figures are calculated from applications stored in your VisitorsMS database.</p></div><span className="live-indicator"><i/> Live API</span></div>
    {error && <div className="notice notice-warning" role="alert"><AlertCircle size={16}/>{error}</div>}
    <div className="section-heading"><div><h2>Organisation overview</h2><p>Counts reflect the applications currently returned by the API (up to 200 records).</p></div><span className="select-button">All available records <ChevronDown size={15}/></span></div>
    <div className="stats-grid">
      <StatCard label="Visitors expected today" value={loading ? '—' : String(todayApplications.length)} note="From arrival dates" icon={Users} tone="purple"/>
      <StatCard label="Currently inside" value={loading ? '—' : String(currentlyInside)} note="Checked-in visits" icon={UserRoundCheck} tone="blue"/>
      <StatCard label="Awaiting approval" value={loading ? '—' : String(awaitingApproval)} note="Pending host decision" icon={Clock3} tone="amber"/>
      <StatCard label="Vehicles registered" value={loading ? '—' : String(vehiclesRegistered)} note="Applications with vehicles" icon={CarFront} tone="green"/>
    </div>
    <div className="content-grid">
      <section className="panel activity-panel"><div className="panel-heading"><div><h2>Recent visitor applications</h2><p>Latest applications returned by the backend.</p></div><NavLink to="/admin/applications" className="text-button">View all <ChevronRight size={15}/></NavLink></div>
        <div className="table-toolbar"><div className="search-box"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search visitors, hosts or plates..."/></div><button className="filter-button" onClick={loadApplications}><RefreshCw size={16}/> Refresh</button></div>
        <div className="table-wrap"><table><thead><tr><th>VISITOR</th><th>HOST / DESTINATION</th><th>ARRIVAL</th><th>VEHICLE</th><th>STATUS</th><th/></tr></thead><tbody>
          {filtered.map((a,i) => { const name=a.visitorName || 'Visitor'; const initials=name.split(/\s+/).slice(0,2).map(p=>p[0]||'').join('').toUpperCase(); return <tr key={a.id || a.reference}><td><div className="visitor-cell"><div className={`visitor-avatar avatar-${i%4}`}>{initials}</div><strong>{name}</strong></div></td><td><span className="host-cell">{a.hostName || '—'}{a.destination ? ` · ${a.destination}` : ''}</span></td><td><span className="time-cell">{formatDashboardTime(a.expectedArrival)}</span></td><td><span className="plate-cell">{a.vehiclePlate || 'On foot'}</span></td><td><Status>{statusLabel(a)}</Status></td><td><span className="row-more"><MoreHorizontal size={18}/></span></td></tr>; })}
        </tbody></table>{!loading && filtered.length===0 && <div className="empty-state">{error ? 'Visitor data could not be loaded.' : 'No visitor applications have been recorded yet.'}</div>}{loading && <div className="empty-state">Loading live visitor applications…</div>}</div>
        <div className="table-footer"><span>Showing {filtered.length} of {applications.length} returned applications</span><NavLink to="/admin/applications" className="pagination-button">Open applications <ChevronRight size={14}/></NavLink></div>
      </section>
      <div className="right-column">
        <section className="panel gate-panel"><div className="panel-heading"><div><h2>Administration shortcuts</h2><p>Manage your organisation</p></div><span className="live-indicator"><i/> Workspace</span></div><NavLink to="/admin/applications" className="gate-action"><div className="gate-action-icon purple-bg"><ClipboardList size={20}/></div><div><strong>Review applications</strong><small>Monitor visitor requests and decisions</small></div><ChevronRight size={17}/></NavLink><NavLink to="/admin/people" className="gate-action"><div className="gate-action-icon lavender-bg"><Users size={20}/></div><div><strong>Manage people</strong><small>Residents, employees and gate teams</small></div><ChevronRight size={17}/></NavLink><NavLink to="/admin/reports" className="gate-action"><div className="gate-action-icon amber-bg"><FileText size={20}/></div><div><strong>View reports</strong><small>Review organisation activity</small></div><ChevronRight size={17}/></NavLink></section>
        <section className="panel movement-panel"><div className="panel-heading"><div><h2>Visitor movements</h2><p>Movement analytics will be connected next</p></div><span className="live-indicator"><i/> Coming next</span></div><div className="empty-state">A dedicated movements summary endpoint will be added before showing this chart.</div></section>
      </div>
    </div>
    <div className="dashboard-footnote"><ShieldCheck size={15}/> Visitor information is protected by organisation-level access controls.</div>
  </div>;
}

const demoApplications = [
  {
    reference: 'VMS-2026-008421', pin: '482619', visitor: 'James Miller', phone: '+234 803 555 0142',
    host: 'Mrs. Adeola', destination: 'Block A, Apartment 12', purpose: 'Personal visit',
    arrival: 'Today, 09:30 AM', approval: 'Approved', status: 'Approved', visitStatus: 'Not checked in',
    vehicle: { type: 'Private car', plate: 'LAG-482-KJ', make: 'Toyota', model: 'Camry', colour: 'Black' },
  },
  {
    reference: 'VMS-2026-008422', pin: '731204', visitor: 'Amina Okafor', phone: '+234 802 111 2233',
    host: 'Mr. Bello', destination: 'Block C, Apartment 04', purpose: 'Family visit',
    arrival: 'Today, 10:15 AM', approval: 'Pending', status: 'Pending', visitStatus: 'Not checked in', vehicle: null,
  },
  {
    reference: 'VMS-2026-008423', pin: '905317', visitor: 'Fatima Nwosu', phone: '+234 809 222 4455',
    host: 'Dr. Hassan', destination: 'Block B, Apartment 08', purpose: 'Personal visit',
    arrival: 'Today, 08:00 AM', approval: 'Approved', status: 'Approved', visitStatus: 'Checked in',
    checkedInAt: '08:31 AM', vehicle: { type: 'Private car', plate: 'KJA-102-DC', make: 'Honda', model: 'Accord', colour: 'Silver' },
  },
  {
    reference: 'VMS-2026-008424', pin: '614208', visitor: 'Peter Okoye', phone: '+234 803 444 8821',
    host: 'Mrs. Adeola', destination: 'Block A, Apartment 12', purpose: 'Family visit',
    arrival: 'Today, 11:30 AM', approval: 'Pending', status: 'Pending', visitStatus: 'Not checked in',
    vehicle: { type: 'Private car', plate: 'ABC-214-LG', make: 'Honda', model: 'Civic', colour: 'Blue' },
  },
  {
    reference: 'VMS-2026-008425', pin: '825190', visitor: 'Grace Johnson', phone: '+234 809 555 1940',
    host: 'Olaitan Abidemi', destination: 'IT Department, Head Office', purpose: 'Business meeting',
    arrival: 'Today, 01:00 PM', approval: 'Pending', status: 'Pending', visitStatus: 'Not checked in',
    vehicle: null,
  },
];

// Frontend demo persistence only. Production records will be stored by the authenticated API.
try {
  const savedDemoApplications = JSON.parse(localStorage.getItem('visitorsms-demo-applications') || 'null');
  if (Array.isArray(savedDemoApplications)) demoApplications.splice(0, demoApplications.length, ...savedDemoApplications);
} catch { /* Ignore invalid local demo data and use the bundled examples. */ }

// Organisation-scoped visitor profiles for the frontend demonstration.
// Production must move this data to the authenticated API and private file storage.
const DEMO_ORGANISATION_ID = 'greenfield-estate';
const DEMO_PROFILES_KEY = `visitorsms:${DEMO_ORGANISATION_ID}:visitor-profiles`;

function loadDemoVisitorProfiles() {
  try {
    const value = JSON.parse(localStorage.getItem(DEMO_PROFILES_KEY) || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}
function saveDemoVisitorProfiles(profiles) {
  try { localStorage.setItem(DEMO_PROFILES_KEY, JSON.stringify(profiles)); }
  catch { /* Browser storage may be unavailable or full. */ }
}
function normaliseVisitorPhone(value) {
  return String(value || '').replace(/[^\d+]/g, '');
}
function saveDemoApplications() {
  try { localStorage.setItem('visitorsms-demo-applications', JSON.stringify(demoApplications)); } catch { /* Storage may be unavailable in private browsing. */ }
}

function resolveDemoApplication(rawValue) {
  const raw = String(rawValue || '').trim();
  if (!raw) return null;
  let reference = raw;
  try {
    const parsed = JSON.parse(raw);
    reference = parsed.applicationReference || parsed.reference || parsed.visitReference || parsed.visitId || raw;
  } catch {
    try {
      const url = new URL(raw);
      reference = url.searchParams.get('ref') || url.searchParams.get('reference') || url.pathname.split('/').filter(Boolean).pop() || raw;
    } catch { /* QR may contain a plain application reference. */ }
  }
  const normalized = String(reference).toUpperCase();
  return demoApplications.find(item => item.reference.toUpperCase() === normalized) || null;
}

function VisitApplicationCard({ application, onCheckIn, onCheckOut, onClear }) {
  if (!application) return null;
  const canCheckIn = application.approval === 'Approved' && application.visitStatus === 'Not checked in';
  const canCheckOut = application.visitStatus === 'Checked in';
  return <section className="panel visit-result-card">
    <div className="result-heading"><div><span className="result-kicker">VISITOR APPLICATION</span><h2>{application.reference}</h2></div><Status>{application.visitStatus === 'Checked in' ? 'Checked in' : application.approval === 'Pending' ? 'Awaiting approval' : application.visitStatus === 'Checked out' ? 'Checked out' : 'Approved'}</Status></div>
    <div className="result-person"><div className="result-avatar"><UserRound size={23}/></div><div><h3>{application.visitor}</h3><p>{application.phone}</p></div></div>
    <div className="result-details-grid">
      <div><small>HOST</small><strong>{application.host}</strong></div>
      <div><small>DESTINATION</small><strong>{application.destination}</strong></div>
      <div><small>PURPOSE OF VISIT</small><strong>{application.purpose}</strong></div>
      <div><small>EXPECTED ARRIVAL</small><strong>{application.arrival}</strong></div>
    </div>
    <div className="result-vehicle">
      <div className="result-vehicle-icon"><CarFront size={20}/></div>
      {application.vehicle ? <div className="result-vehicle-copy"><small>REGISTERED VEHICLE</small><strong>{application.vehicle.make} {application.vehicle.model} · {application.vehicle.colour}</strong><span>{application.vehicle.type} · {application.vehicle.plate}</span></div> : <div className="result-vehicle-copy"><small>ARRIVAL METHOD</small><strong>On foot — no vehicle registered</strong></div>}
      {application.vehicle && <span className="vehicle-verified"><BadgeCheck size={14}/> Registered</span>}
    </div>
    {application.visitStatus === 'Checked in' && <div className="visit-time-note"><Clock3 size={15}/> Checked in at {application.checkedInAt || 'Time recorded by gate'}. Visit remains open until checkout is recorded.</div>}
    {application.approval === 'Pending' && <div className="notice notice-warning"><AlertCircle size={17}/> This application is awaiting host approval. Entry cannot be recorded yet.</div>}
    {application.visitStatus === 'Checked out' && <div className="notice notice-neutral"><Info size={17}/> This visit has already been checked out. No further gate action is available.</div>}
    <div className="result-actions">
      {canCheckIn && <button className="button button-primary" onClick={() => onCheckIn(application.reference)}><LogOut size={16}/> Confirm check-in</button>}
      {canCheckOut && <button className="button button-primary button-checkout" onClick={() => onCheckOut(application.reference)}><DoorOpen size={16}/> Confirm check-out</button>}
      {!canCheckIn && !canCheckOut && <button className="button button-outline" disabled> No gate action available</button>}
      <button className="button button-quiet" onClick={onClear}>Clear result</button>
    </div>
    <p className="result-disclaimer"><ShieldCheck size={14}/> Demonstration record only. Live application data and audit logging will be connected to the secure API in the backend milestone.</p>
  </section>;
}

function ScannerPage({ portal = 'security' }) {
  const isReception = portal === 'reception';
  const [cameraState,setCameraState]=useState('idle'); const [cameraError,setCameraError]=useState(''); const [manualReference,setManualReference]=useState(''); const [lookupError,setLookupError]=useState(''); const [application,setApplication]=useState(null); const [busy,setBusy]=useState(false);
  const scannerRef=useRef(null); const mountedRef=useRef(true);
  useEffect(()=>{mountedRef.current=true;return()=>{mountedRef.current=false;if(scannerRef.current)scannerRef.current.stop().catch(()=>{}).finally(()=>scannerRef.current?.clear());};},[]);
  const stopScanner=async()=>{const scanner=scannerRef.current;if(scanner){try{if(scanner.isScanning)await scanner.stop();}catch{}try{scanner.clear();}catch{}scannerRef.current=null;}if(mountedRef.current)setCameraState('idle');};
  const handleScan=async decodedText=>{await stopScanner();setBusy(true);try{const data=await vmsApi('/access/lookup-qr',{method:'POST',body:JSON.stringify({qrPayload:decodedText})});setApplication(apiApplication(data.application));setLookupError('');setCameraError('');}catch(e){setApplication(null);setLookupError(e.message||'This QR pass could not be verified.');}finally{setBusy(false);}};
  const startScanner=async()=>{setCameraError('');setLookupError('');try{const scanner=new Html5Qrcode('visitor-qr-reader');scannerRef.current=scanner;setCameraState('starting');await scanner.start({facingMode:'environment'},{fps:10,qrbox:{width:240,height:240},aspectRatio:1},handleScan,()=>{});if(mountedRef.current)setCameraState('active');}catch(e){scannerRef.current=null;if(mountedRef.current){setCameraState('idle');setCameraError(e?.message||'Unable to access the camera.');}}};
  const findApplication=async()=>{setBusy(true);setLookupError('');try{const data=await vmsApi('/applications');const found=(data.applications||[]).find(x=>String(x.reference).toUpperCase()===manualReference.trim().toUpperCase());if(!found)throw new Error('No application with that reference was found in this organisation.');setApplication(apiApplication(found));}catch(e){setApplication(null);setLookupError(e.message||'Unable to find this application.');}finally{setBusy(false);}};
  const updateVisit=async(_ref,nextStatus)=>{if(!application?.id)return;const action=nextStatus==='Checked in'?'check-in':'check-out';setBusy(true);try{await vmsApi(`/access/${encodeURIComponent(application.id)}/${action}`,{method:'POST',body:JSON.stringify({verificationMethod:'qr'})});setApplication(current=>({...current,visitStatus:nextStatus}));setLookupError('Visit movement recorded successfully.');}catch(e){setLookupError(e.message||'Unable to record this movement.');}finally{setBusy(false);}};
  return <div className="page-content"><PageTitle eyebrow={isReception?'RECEPTION PORTAL':'SECURITY PORTAL'} title="QR code scanner" description="Scan a real visitor access pass. The server validates the credential before displaying the application." action={<span className="secure-label"><ShieldCheck size={15}/> Live verification</span>}/><div className="scanner-layout"><section className="panel scanner-card"><div className="scanner-card-heading"><div><h2>Scan visitor pass</h2><p>Position the visitor's QR code inside the scanning frame.</p></div><span className={`camera-label ${cameraState==='active'?'':'camera-label-idle'}`}><span/>{cameraState==='active'?'Camera active':cameraState==='starting'?'Starting camera…':'Camera not started'}</span></div><div className="scanner-viewport"><div id="visitor-qr-reader" className="qr-reader-mount"><div className="scanner-placeholder"><div className="scan-corners"><i/><i/><i/><i/></div><QrCode size={78}/><strong>{cameraState==='starting'?'Starting camera…':'Ready to scan'}</strong><span>A successful scan retrieves the live application; it never checks a visitor in automatically.</span></div></div></div><div className="scanner-controls">{cameraState==='active'?<button className="button button-outline" onClick={stopScanner}><CameraOff size={16}/> Stop camera</button>:<button className="button button-primary" onClick={startScanner} disabled={cameraState==='starting'}><Camera size={16}/> Start camera scanner</button>}<span className="scanner-secure-note"><ShieldCheck size={14}/> Server-side QR validation</span></div>{cameraError&&<div className="notice notice-warning">{cameraError}</div>}{lookupError&&<div className="notice notice-warning">{lookupError}</div>}</section><aside className="scanner-side"><section className="panel manual-card"><h3>Can't scan the QR code?</h3><p>Search by the application reference provided by the visitor.</p><div className="search-box"><Search size={16}/><input value={manualReference} onChange={e=>setManualReference(e.target.value)} onKeyDown={e=>e.key==='Enter'&&findApplication()} placeholder="Application reference"/></div><button className="button button-outline full-width" onClick={findApplication} disabled={!manualReference.trim()||busy}><SearchCheck size={16}/> Find application</button></section></aside></div><div className="scanner-result-area">{application?<VisitApplicationCard application={application} onCheckIn={ref=>updateVisit(ref,'Checked in')} onCheckOut={ref=>updateVisit(ref,'Checked out')} onClear={()=>setApplication(null)}/>:<div className="panel result-empty"><div className="result-empty-icon"><ClipboardList size={23}/></div><strong>Live visitor application will appear here</strong><p>Scan a real QR pass or search by application reference.</p></div>}</div></div>;
}

function PinPage({ portal = 'security' }) {
  const isReception=portal==='reception'; const [pin,setPin]=useState(''); const [application,setApplication]=useState(null); const [error,setError]=useState(''); const [busy,setBusy]=useState(false);
  const verifyPin=async()=>{setBusy(true);setError('');try{const data=await vmsApi('/access/lookup-pin',{method:'POST',body:JSON.stringify({pin})});setApplication(apiApplication(data.application));}catch(e){setApplication(null);setError(e.message||'No active approved visit matches this PIN.');}finally{setBusy(false);}};
  const updateVisit=async(_ref,nextStatus)=>{if(!application?.id)return;const action=nextStatus==='Checked in'?'check-in':'check-out';setBusy(true);setError('');try{await vmsApi(`/access/${encodeURIComponent(application.id)}/${action}`,{method:'POST',body:JSON.stringify({verificationMethod:'pin'})});setApplication(current=>({...current,visitStatus:nextStatus}));}catch(e){setError(e.message||'Unable to record visit movement.');}finally{setBusy(false);}};
  return <div className="page-content"><PageTitle eyebrow={isReception?'RECEPTION PORTAL':'SECURITY PORTAL'} title="Access PIN verification" description="Verify the visitor's live access PIN against the organisation database."/><div className="pin-layout"><section className="panel pin-card"><div className="pin-icon"><KeyRound size={25}/></div><h2>Enter visitor PIN</h2><p>Ask the visitor for the six-digit PIN issued with the approved access pass.</p><label className="field-label" htmlFor="visitor-pin">VISITOR ACCESS PIN</label><input id="visitor-pin" className="pin-input" value={pin} onChange={e=>{setPin(e.target.value.replace(/\D/g,'').slice(0,6));setError('');}} onKeyDown={e=>e.key==='Enter'&&verifyPin()} placeholder="Enter 6-digit PIN" inputMode="numeric"/><button className="button button-primary full-width" disabled={pin.length!==6||busy} onClick={verifyPin}>{busy?'Verifying…':'Verify access PIN'} <ChevronRight size={16}/></button>{error&&<div className="notice notice-warning pin-error"><AlertCircle size={16}/>{error}</div>}<div className="pin-note"><ShieldCheck size={15}/> PIN is checked by the secure backend.</div></section><section className="panel pin-help"><h3>Verification steps</h3><p>Verification retrieves the application only. Staff must review and confirm the gate action.</p><div className="info-step"><span>1</span><div><strong>Enter the visitor's PIN</strong><small>Use the six-digit credential.</small></div></div><div className="info-step"><span>2</span><div><strong>Review visitor details</strong><small>Confirm the host, destination and vehicle.</small></div></div><div className="info-step"><span>3</span><div><strong>Record check-in or check-out</strong><small>The backend records the movement and audit event.</small></div></div></section></div>{application&&<div className="pin-result-wrap"><VisitApplicationCard application={application} onCheckIn={ref=>updateVisit(ref,'Checked in')} onCheckOut={ref=>updateVisit(ref,'Checked out')} onClear={()=>setApplication(null)}/></div>}</div>;
}


function ApplicationsPage() {
  const [records, setRecords] = useState([]);
  const [filter, setFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [showReject, setShowReject] = useState(false);

  const formatArrival = value => {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString([], {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  };

  const mapApplication = row => {
    const approval = row.approvalStatus === 'approved' ? 'Approved'
      : row.approvalStatus === 'rejected' ? 'Rejected'
      : row.approvalStatus === 'more_info' ? 'More information required' : 'Pending';
    const visitStatus = row.visitStatus === 'checked_in' ? 'Checked in'
      : row.visitStatus === 'checked_out' ? 'Checked out' : 'Not checked in';
    const vehicle = row.vehiclePlate ? {
      plate: row.vehiclePlate,
      make: row.vehicleMake || '',
      model: row.vehicleModel || '',
      colour: row.vehicleColour || '',
      type: 'Registered vehicle'
    } : null;
    return {
      ...row,
      reference: row.reference,
      visitor: row.visitorName || 'Visitor',
      phone: row.visitorPhone || '',
      email: row.visitorEmail || '',
      host: row.hostName || '—',
      destination: row.destination || '—',
      purpose: row.purpose || '—',
      arrival: formatArrival(row.expectedArrival),
      expectedArrival: row.expectedArrival,
      approval,
      status: approval,
      visitStatus,
      vehicle,
      passIssued: approval === 'Approved',
      rejectionReason: row.decisionReason || ''
    };
  };

  const loadApplications = async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await vmsApi('/applications');
      const mapped = (Array.isArray(payload.applications) ? payload.applications : []).map(mapApplication);
      setRecords(mapped);
      setSelected(current => current ? mapped.find(item => item.id === current.id) || null : null);
    } catch (err) {
      setError(err.message || 'Unable to load visitor applications.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadApplications(); }, []);

  const counts = useMemo(() => ({
    All: records.length,
    Pending: records.filter(r => r.approval === 'Pending').length,
    Approved: records.filter(r => r.approval === 'Approved').length,
    Rejected: records.filter(r => r.approval === 'Rejected').length,
    'More information': records.filter(r => r.approval === 'More information required').length,
  }), [records]);

  const filtered = useMemo(() => records.filter(r => {
    const matchesFilter = filter === 'All' || (filter === 'More information'
      ? r.approval === 'More information required' : r.approval === filter);
    const haystack = `${r.visitor} ${r.phone} ${r.reference} ${r.host} ${r.destination} ${r.vehicle?.plate || 'on foot'}`.toLowerCase();
    return matchesFilter && haystack.includes(query.toLowerCase());
  }), [records, filter, query]);

  const updateDecision = async (record, decision, reason = '') => {
    if (!record?.id) {
      setError('This application has no database ID. Refresh the list and try again.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await vmsApi(`/applications/${encodeURIComponent(record.id)}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, ...(reason ? { reason } : {}) })
      });
      const approval = decision === 'approved' ? 'Approved'
        : decision === 'rejected' ? 'Rejected' : 'More information required';
      const updated = { ...record, approval, status: approval, passIssued: decision === 'approved', rejectionReason: decision === 'rejected' ? reason : '' };
      setRecords(current => current.map(item => item.id === record.id ? updated : item));
      setSelected(updated);
      setNotice(result.message || `Application ${decision} successfully.`);
      if (decision === 'approved' && result.accessPass) {
        setNotice('Application approved. A one-time QR credential and access PIN were returned by the server. Deliver them securely to the visitor; they are not saved in this page.');
      }
      setShowReject(false);
      setRejectReason('');
      await loadApplications();
      setSelected(current => current?.id === record.id ? { ...updated } : current);
    } catch (err) {
      setError(err.message || 'The decision could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const approve = record => updateDecision(record, 'approved');
  const requestInfo = record => updateDecision(record, 'more_info', 'Additional information is required before this visit can be approved.');
  const reject = record => {
    if (!rejectReason.trim()) return;
    updateDecision(record, 'rejected', rejectReason.trim());
  };

  return <div className="page-content">
    <PageTitle eyebrow="WORKSPACE" title="Visitor applications" description="Review visitor requests, verify host and vehicle details, and manage approval decisions." action={<button className="button button-primary" onClick={loadApplications} disabled={loading}><RefreshCw size={15}/> Refresh applications</button>}/>
    <div className="application-policy-strip"><div className="policy-icon"><CarFront size={19}/></div><div><strong>Vehicle policy: organisation-configured vehicle limit</strong><p>Vehicle details are retrieved from the organisation's visitor application records.</p></div><span className="policy-tag">Database records</span></div>
    <div className="application-stats">
      <div className="application-stat"><span>Total applications</span><strong>{loading ? '—' : counts.All}</strong><small>Applications returned by API</small></div>
      <div className="application-stat pending"><span>Pending approval</span><strong>{loading ? '—' : counts.Pending}</strong><small>Require a decision</small></div>
      <div className="application-stat approved"><span>Approved</span><strong>{loading ? '—' : counts.Approved}</strong><small>Access pass issued by server</small></div>
      <div className="application-stat rejected"><span>Rejected</span><strong>{loading ? '—' : counts.Rejected}</strong><small>Access not authorised</small></div>
    </div>
    {error && <div className="notice notice-warning" role="alert"><AlertCircle size={16}/>{error}</div>}
    <section className="panel applications-panel">
      <div className="applications-heading"><div><h2>Applications received</h2><p>Search and review visitor requests for this organisation.</p></div><span className="application-total">{filtered.length} records</span></div>
      <div className="application-toolbar"><div className="search-box application-search"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search name, phone, reference, host or plate..."/></div><div className="application-filters">{['All','Pending','Approved','Rejected','More information'].map(item => <button key={item} className={`application-filter ${filter === item ? 'selected' : ''}`} onClick={() => setFilter(item)}>{item}<span>{counts[item]}</span></button>)}</div></div>
      <div className="table-wrap applications-table-wrap"><table className="applications-table"><thead><tr><th>VISITOR</th><th>APPLICATION</th><th>HOST / DESTINATION</th><th>ARRIVAL</th><th>VEHICLE</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>
        {filtered.map(record => <tr key={record.id}>
          <td><div className="visitor-cell"><div className="visitor-avatar avatar-0">{record.visitor.split(' ').map(x=>x[0]).slice(0,2).join('').toUpperCase()}</div><div className="application-visitor"><strong>{record.visitor}</strong><small>{record.phone}</small></div></div></td>
          <td><span className="application-reference">{record.reference}</span></td>
          <td><div className="application-host"><strong>{record.host}</strong><small>{record.destination}</small></div></td>
          <td><span className="time-cell">{record.arrival}</span></td>
          <td>{record.vehicle ? <div className="application-vehicle"><strong>{record.vehicle.plate}</strong><small>{record.vehicle.make} {record.vehicle.model}</small></div> : <span className="on-foot-label">On foot</span>}</td>
          <td><Status>{record.approval === 'Pending' ? 'Awaiting approval' : record.approval === 'Approved' ? 'Approved' : record.approval === 'Rejected' ? 'Rejected' : 'More information required'}</Status></td>
          <td><button className="application-view-button" onClick={() => { setSelected(record); setNotice(''); setShowReject(false); setRejectReason(''); }}>Review <ChevronRight size={14}/></button></td>
        </tr>)}
      </tbody></table>
      {loading && <div className="empty-state">Loading applications from the database…</div>}
      {!loading && filtered.length === 0 && <div className="empty-state">{error ? 'Applications could not be loaded.' : 'No applications match your search or selected filter.'}</div>}</div>
      <div className="applications-footer"><span>Showing {filtered.length} of {records.length} applications returned by the API (maximum 200)</span><span><ShieldCheck size={13}/> Live organisation data</span></div>
    </section>

    {selected && <div className="application-modal-backdrop" onClick={() => !saving && setSelected(null)}>
      <section className="application-drawer" role="dialog" aria-modal="true" aria-label="Review visitor application" onClick={e => e.stopPropagation()}>
        <div className="drawer-header"><div><span className="result-kicker">APPLICATION REVIEW</span><h2>{selected.reference}</h2></div><button className="icon-button" onClick={() => setSelected(null)} aria-label="Close review" disabled={saving}><X size={19}/></button></div>
        <div className="drawer-status-row"><Status>{selected.approval === 'Pending' ? 'Awaiting approval' : selected.approval === 'Approved' ? 'Approved' : selected.approval === 'Rejected' ? 'Rejected' : 'More information required'}</Status><span className="drawer-arrival"><CalendarDays size={14}/>{selected.arrival}</span></div>
        <div className="drawer-person"><div className="result-avatar"><UserRound size={23}/></div><div><h3>{selected.visitor}</h3><p>{selected.phone}{selected.email ? ` · ${selected.email}` : ''}</p></div></div>
        <div className="drawer-section"><h3>Visit details</h3><div className="drawer-detail-grid"><div><small>HOST</small><strong>{selected.host}</strong></div><div><small>DESTINATION</small><strong>{selected.destination}</strong></div><div><small>PURPOSE</small><strong>{selected.purpose}</strong></div><div><small>EXPECTED ARRIVAL</small><strong>{selected.arrival}</strong></div></div></div>
        <div className="drawer-section"><h3>Vehicle information</h3>{selected.vehicle ? <div className="drawer-vehicle"><div className="result-vehicle-icon"><CarFront size={20}/></div><div><strong>{selected.vehicle.make} {selected.vehicle.model}</strong><small>{selected.vehicle.colour || 'Colour not provided'} · {selected.vehicle.type}</small><b>{selected.vehicle.plate}</b></div><BadgeCheck size={17} className="vehicle-check-icon"/></div> : <div className="drawer-no-vehicle"><UserRound size={17}/> Visitor arriving on foot — no vehicle registered.</div>}<p className="vehicle-policy-note">Vehicle details shown are those stored against this application.</p></div>
        {selected.rejectionReason && <div className="notice notice-warning"><AlertCircle size={16}/> Decision note: {selected.rejectionReason}</div>}
        {selected.approval === 'Approved' && <div className="pass-issued-note"><BadgeCheck size={17}/><div><strong>Application approved</strong><small>The backend generated the access credentials at approval. Raw QR/PIN values are returned only once and are not stored in this browser page. The secure visitor delivery flow is a separate integration step.</small></div></div>}
        {selected.approval === 'Pending' && <div className="drawer-section"><h3>Review decision</h3><p className="drawer-help">Approve only after confirming the visitor, host, destination and any registered vehicle details.</p>
          {showReject ? <div className="reject-box"><label htmlFor="reject-reason">Reason for rejection</label><textarea id="reject-reason" value={rejectReason} onChange={e => setRejectReason(e.target.value)} placeholder="Enter a clear reason for the visitor and host..."/><div className="reject-actions"><button className="button button-quiet" disabled={saving} onClick={() => {setShowReject(false);setRejectReason('');}}>Cancel</button><button className="button button-danger" disabled={!rejectReason.trim() || saving} onClick={() => reject(selected)}>{saving ? 'Saving…' : 'Confirm rejection'}</button></div></div>
          : <div className="decision-actions"><button className="button button-primary" disabled={saving} onClick={() => approve(selected)}><Check size={16}/> {saving ? 'Saving…' : 'Approve application'}</button><button className="button button-outline" disabled={saving} onClick={() => requestInfo(selected)}><Info size={16}/> Request information</button><button className="button button-danger-outline" disabled={saving} onClick={() => setShowReject(true)}><XCircle size={16}/> Reject</button></div>}
        </div>}
        {selected.approval !== 'Pending' && <div className="drawer-footer"><button className="button button-quiet" onClick={() => setSelected(null)}>Close review</button></div>}
      </section>
    </div>}
    {notice && <div className="application-toast"><CheckCircle2 size={17}/>{notice}<button onClick={() => setNotice('')} aria-label="Dismiss"><X size={15}/></button></div>}
  </div>;
}

function apiApplication(row) {
  const approval = row.approvalStatus === 'approved' ? 'Approved' : row.approvalStatus === 'rejected' ? 'Rejected' : row.approvalStatus === 'more_info' ? 'More information required' : 'Pending';
  const visitStatus = row.visitStatus === 'checked_in' ? 'Checked in' : row.visitStatus === 'checked_out' ? 'Checked out' : 'Not checked in';
  return { ...row, visitor: row.visitorName || 'Visitor', phone: row.visitorPhone || '', email: row.visitorEmail || '', host: row.hostName || '—', destination: row.destination || '—', arrival: row.expectedArrival ? new Date(row.expectedArrival).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—', approval, status: approval, visitStatus, vehicle: row.vehiclePlate ? { plate: row.vehiclePlate, make: row.vehicleMake || '', model: row.vehicleModel || '', colour: row.vehicleColour || '', type: 'Registered vehicle' } : null, rejectionReason: row.decisionReason || '' };
}

function HostDashboard({ hostType }) {
  const isResident = hostType === 'resident';
  const [records, setRecords] = useState([]);
  const [selected, setSelected] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [showReject, setShowReject] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const load = async () => {
    setLoading(true); setError('');
    try { const data = await vmsApi('/applications'); setRecords((data.applications || []).map(apiApplication)); }
    catch (e) { setError(e.message || 'Unable to load your visitor requests.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const pending = records.filter(r => ['Pending','More information required'].includes(r.approval));
  const approved = records.filter(r => r.approval === 'Approved');
  const current = records.filter(r => r.visitStatus === 'Checked in');
  const decide = async (record, decision, reason = '') => {
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await vmsApi(`/applications/${encodeURIComponent(record.id)}/decision`, { method: 'POST', body: JSON.stringify({ decision, ...(reason ? { reason } : {}) }) });
      setNotice(decision === 'approved' ? 'Visitor approved. The server issued a one-time pass credential; deliver it securely to the visitor.' : result.message || `Application ${decision}.`);
      setSelected(null); setShowReject(false); setRejectReason(''); await load();
    } catch (e) { setError(e.message || 'Unable to save your decision.'); }
    finally { setSaving(false); }
  };
  const reject = () => selected && rejectReason.trim() && decide(selected, 'rejected', rejectReason.trim());
  return <div className="page-content host-page">
    <PageTitle eyebrow={isResident ? 'RESIDENT PORTAL' : 'EMPLOYEE PORTAL'} title={isResident ? 'Your visitor requests' : 'Your visitor requests'} description={isResident ? 'Review requests addressed to your resident account and manage visitors to your home.' : 'Review requests addressed to your employee account and manage visitors to your workplace.'} action={<><button className="button button-outline" onClick={load} disabled={loading}><RefreshCw size={15}/> Refresh</button><NavLink className="button button-primary" to={isResident ? '/resident/invitations' : '/employee/invitations'}><Plus size={16}/> Invite a visitor</NavLink></>}/>
    <div className="host-welcome-strip"><div className="host-welcome-icon"><UserCheck size={21}/></div><div><strong>Live visitor records</strong><p>Only applications assigned to your signed-in account are returned by the server. Reception staff cannot approve these requests.</p></div><span className="live-indicator"><i/> Live API</span></div>
    {error && <div className="notice notice-warning"><AlertCircle size={16}/>{error}</div>}{notice && <div className="notice notice-success"><CheckCircle2 size={16}/>{notice}</div>}
    <div className="host-stats-grid"><StatCard label="Awaiting your approval" value={loading?'—':String(pending.length).padStart(2,'0')} note="Needs your review" icon={Clock3} tone="amber"/><StatCard label="Approved visitors" value={loading?'—':String(approved.length).padStart(2,'0')} note="Approved requests" icon={BadgeCheck} tone="green"/><StatCard label="Currently visiting" value={loading?'—':String(current.length).padStart(2,'0')} note="Visit still open" icon={Users} tone="blue"/><StatCard label="Total requests" value={loading?'—':String(records.length).padStart(2,'0')} note="Your applications" icon={ClipboardList} tone="purple"/></div>
    <section className="panel host-requests-panel"><div className="panel-heading"><div><h2>Requests requiring your attention</h2><p>Approve or decline a visitor before they travel.</p></div><span className="application-total">{pending.length} pending</span></div>
      {loading ? <div className="empty-state">Loading your requests from the database…</div> : pending.length ? <div className="host-request-list">{pending.map(record=><article className="host-request-card" key={record.id}><div className="host-request-main"><div className="visitor-avatar avatar-0">{record.visitor.split(' ').map(x=>x[0]).slice(0,2).join('')}</div><div className="host-request-person"><strong>{record.visitor}</strong><small>{record.phone} · {record.reference}</small><span><CalendarDays size={13}/>{record.arrival}</span></div><Status>Awaiting approval</Status></div><div className="host-request-meta"><div><small>VISIT PURPOSE</small><strong>{record.purpose}</strong></div><div><small>DESTINATION</small><strong>{record.destination}</strong></div><div><small>VEHICLE</small><strong>{record.vehicle ? `${record.vehicle.make} ${record.vehicle.model} · ${record.vehicle.plate}` : 'On foot'}</strong></div></div><div className="host-request-actions"><button className="button button-primary" onClick={()=>{setSelected(record);setShowReject(false);setRejectReason('');}}><Eye size={15}/> Review request</button></div></article>)}</div> : <div className="host-empty-state"><div className="result-empty-icon"><CheckCircle2 size={23}/></div><strong>You're all caught up</strong><p>No visitor applications are currently awaiting your decision.</p></div>}
    </section>
    <section className="panel host-history-panel"><div className="panel-heading"><div><h2>Your recent visitor requests</h2><p>Applications assigned to your account, including approved and completed visits.</p></div></div><div className="table-wrap"><table><thead><tr><th>VISITOR</th><th>REFERENCE</th><th>ARRIVAL</th><th>VEHICLE</th><th>APPROVAL</th><th>VISIT</th></tr></thead><tbody>{records.map(r=><tr key={r.id}><td><strong>{r.visitor}</strong><small>{r.phone}</small></td><td><span className="application-reference">{r.reference}</span></td><td>{r.arrival}</td><td>{r.vehicle?.plate || 'On foot'}</td><td>{r.approval}</td><td>{r.visitStatus}</td></tr>)}</tbody></table>{!loading&&!records.length&&<div className="empty-state">No visitor requests have been assigned to your account yet.</div>}</div><div className="applications-footer"><span>Showing {records.length} live records</span><span><ShieldCheck size={13}/> Tenant and host scoped</span></div></section>
    {selected && <div className="application-modal-backdrop" onClick={()=>!saving&&setSelected(null)}><section className="application-drawer host-review-drawer" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}><div className="drawer-header"><div><span className="result-kicker">HOST APPROVAL</span><h2>{selected.reference}</h2></div><button className="icon-button" onClick={()=>setSelected(null)} disabled={saving}><X size={19}/></button></div><div className="drawer-person"><div className="result-avatar"><UserRound size={23}/></div><div><h3>{selected.visitor}</h3><p>{selected.phone}</p></div></div><div className="drawer-section"><h3>Visit request</h3><div className="drawer-detail-grid"><div><small>DESTINATION</small><strong>{selected.destination}</strong></div><div><small>PURPOSE</small><strong>{selected.purpose}</strong></div><div><small>EXPECTED ARRIVAL</small><strong>{selected.arrival}</strong></div><div><small>VEHICLE</small><strong>{selected.vehicle?.plate || 'On foot'}</strong></div></div></div>
      {showReject ? <div className="reject-box"><label>Reason for rejection</label><textarea value={rejectReason} onChange={e=>setRejectReason(e.target.value)} placeholder="Explain why this visit cannot be approved..."/><div className="reject-actions"><button className="button button-quiet" onClick={()=>setShowReject(false)}>Cancel</button><button className="button button-danger" disabled={!rejectReason.trim()||saving} onClick={reject}>{saving?'Saving…':'Confirm rejection'}</button></div></div> : <div className="decision-actions"><button className="button button-primary" disabled={saving} onClick={()=>decide(selected,'approved')}><Check size={16}/> {saving?'Saving…':'Approve visitor'}</button><button className="button button-outline" disabled={saving} onClick={()=>decide(selected,'more_info','Additional information is required before this visit can be approved.')}><Info size={16}/> Request information</button><button className="button button-danger-outline" disabled={saving} onClick={()=>setShowReject(true)}><XCircle size={16}/> Reject application</button></div>}
    </section></div>}
  </div>;
}

function ReceptionLivePage({ section = 'overview' }) {
  const [records,setRecords]=useState([]); const [events,setEvents]=useState([]); const [loading,setLoading]=useState(true); const [error,setError]=useState(''); const [query,setQuery]=useState(''); const [busyId,setBusyId]=useState(''); const [notice,setNotice]=useState('');
  const load=async()=>{setLoading(true);setError('');try{const data=await vmsApi('/applications');setRecords((data.applications||[]).map(apiApplication));if(section==='history'){const h=await vmsApi('/access/history');setEvents(h.events||[]);}}catch(e){setError(e.message||'Unable to load reception records.');}finally{setLoading(false);}};
  useEffect(()=>{load();},[section]);
  const current=records.filter(r=>r.visitStatus==='Checked in'); const pending=records.filter(r=>['Pending','More information required'].includes(r.approval));
  const visible=(section==='current-visitors'?current:section==='pending'?pending:records).filter(r=>`${r.visitor} ${r.phone} ${r.reference} ${r.host} ${r.destination}`.toLowerCase().includes(query.toLowerCase()));
  const movement=async(record,type)=>{setBusyId(record.id);setError('');setNotice('');try{const result=await vmsApi(`/access/${encodeURIComponent(record.id)}/${type}`,{method:'POST',body:JSON.stringify({verificationMethod:'manual'})});setNotice(result.message);await load();}catch(e){setError(e.message||'Unable to record visitor movement.');}finally{setBusyId('');}};
  const title=section==='current-visitors'?'Current visitors':section==='pending'?'Host responses':section==='history'?'Reception movement log':section==='lookup'?'Find an application':'Reception workspace';
  return <div className="page-content"><PageTitle eyebrow="RECEPTIONIST PORTAL" title={title} description={section==='history'?'Live check-in and check-out events recorded by your organisation.':section==='pending'?'Visitor requests awaiting a host decision. Reception can monitor status but cannot approve on behalf of the host.':'Live visitor applications and visit movements for your organisation.'} action={<button className="button button-outline" onClick={load} disabled={loading}><RefreshCw size={15}/> Refresh</button>}/>
    <div className="host-stats-grid"><StatCard label="All applications" value={loading?'—':String(records.length)} note="Live tenant records" icon={ClipboardList}/><StatCard label="Awaiting host" value={loading?'—':String(pending.length)} note="Approval required" icon={Clock3} tone="amber"/><StatCard label="Currently inside" value={loading?'—':String(current.length)} note="Not checked out" icon={Users} tone="blue"/><StatCard label="Approved" value={loading?'—':String(records.filter(r=>r.approval==='Approved').length)} note="Pass eligible" icon={BadgeCheck} tone="green"/></div>
    {error&&<div className="notice notice-warning"><AlertCircle size={16}/>{error}</div>}{notice&&<div className="notice notice-success"><CheckCircle2 size={16}/>{notice}</div>}
    {section==='register' ? <section className="panel"><h2>Walk-in registration</h2><p>The current backend requires every visitor application to be linked to a host invitation. Direct receptionist-created walk-in applications are not yet supported, so this screen will not create a fake or unapproved record.</p><p>Please ask the host to create an invitation, or use an existing visitor registration link.</p></section> : section==='history' ? <section className="panel applications-panel"><div className="applications-heading"><div><h2>Recorded movements</h2><p>Check-in and check-out events from the database.</p></div><span className="application-total">{events.length} events</span></div><div className="table-wrap"><table className="applications-table"><thead><tr><th>TIME</th><th>VISITOR</th><th>REFERENCE</th><th>MOVEMENT</th><th>RECORDED BY</th><th>ACCESS POINT</th></tr></thead><tbody>{events.map(e=><tr key={e.id}><td>{new Date(e.eventAt).toLocaleString()}</td><td>{e.visitorName}</td><td>{e.reference}</td><td>{e.eventType==='check_in'?'Check-in':'Check-out'} ({e.verificationMethod})</td><td>{e.actorName}</td><td>{e.accessPointName||'—'}</td></tr>)}</tbody></table>{!loading&&!events.length&&<div className="empty-state">No check-in or check-out events have been recorded.</div>}</div></section> : <section className="panel applications-panel"><div className="applications-heading"><div><h2>{section==='pending'?'Awaiting host response':section==='current-visitors'?'Visitors currently inside':'Visitor applications'}</h2><p>Records are loaded from your organisation's VisitorsMS database.</p></div><span className="application-total">{visible.length} records</span></div><div className="search-box application-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search visitor, phone, reference or host..."/></div><div className="table-wrap"><table className="applications-table"><thead><tr><th>VISITOR</th><th>REFERENCE</th><th>HOST / DESTINATION</th><th>EXPECTED ARRIVAL</th><th>APPROVAL</th><th>VISIT STATUS</th><th>ACTION</th></tr></thead><tbody>{visible.map(r=><tr key={r.id}><td><strong>{r.visitor}</strong><small>{r.phone}</small></td><td>{r.reference}</td><td><strong>{r.host}</strong><small>{r.destination}</small></td><td>{r.arrival}</td><td>{r.approval}</td><td>{r.visitStatus}</td><td>{r.approval==='Approved'&&r.visitStatus==='Not checked in'?<button className="button button-primary" disabled={busyId===r.id} onClick={()=>movement(r,'check-in')}>{busyId===r.id?'Saving…':'Check in'}</button>:r.visitStatus==='Checked in'?<button className="button button-outline" disabled={busyId===r.id} onClick={()=>movement(r,'check-out')}>{busyId===r.id?'Saving…':'Check out'}</button>:<span>—</span>}</td></tr>)}</tbody></table>{loading&&<div className="empty-state">Loading live reception data…</div>}{!loading&&!visible.length&&<div className="empty-state">No matching visitor records.</div>}</div></section>}
  </div>;
}


const initialPeople = [
  { id: 1, name: 'Mrs. Adeola', category: 'Resident', relationship: 'Homeowner', location: 'Block A · Apartment 12', email: 'adeola@example.com', phone: '+234 803 111 2200', access: 'Host approver', status: 'Active' },
  { id: 2, name: 'Mr. Bello', category: 'Resident', relationship: 'Tenant', location: 'Block C · Apartment 04', email: 'bello@example.com', phone: '+234 802 222 3300', access: 'Host approver', status: 'Active' },
  { id: 3, name: 'Dr. Hassan', category: 'Resident', relationship: 'Homeowner', location: 'Block B · Apartment 08', email: 'hassan@example.com', phone: '+234 809 333 4400', access: 'Host approver', status: 'Active' },
  { id: 4, name: 'Olaitan Abidemi', category: 'Employee', relationship: 'IT Department · IT Support', location: 'Head Office', email: 'olaitan@example.com', phone: '+234 803 444 5500', access: 'Employee host', status: 'Active' },
  { id: 5, name: 'Grace Williams', category: 'Employee', relationship: 'Human Resources · HR Officer', location: 'Head Office', email: 'grace@example.com', phone: '+234 802 555 6600', access: 'Employee host', status: 'Active' },
  { id: 6, name: 'Samuel Okafor', category: 'Security', relationship: 'Gate security', location: 'Main Gate', email: 'samuel@example.com', phone: '+234 809 666 7700', access: 'QR & PIN verification', status: 'Active' },
  { id: 7, name: 'Aisha Musa', category: 'Reception', relationship: 'Receptionist', location: 'Main Reception', email: 'aisha@example.com', phone: '+234 801 777 8800', access: 'Visitor check-in desk', status: 'Active' },
];

function PeopleManagementPage() {
  const [people,setPeople]=useState([]); const [tab,setTab]=useState('All users'); const [query,setQuery]=useState(''); const [showForm,setShowForm]=useState(false); const [notice,setNotice]=useState(''); const [error,setError]=useState(''); const [loading,setLoading]=useState(true); const [saving,setSaving]=useState(false); const [activation,setActivation]=useState(null);
  const [form,setForm]=useState({fullName:'',role:'resident',email:'',phone:'',relationship:'',location:''});
  const load=async()=>{setLoading(true);setError('');try{const data=await vmsApi('/organisation-users');setPeople(data.people||[]);}catch(e){setError(e.message||'Unable to load organisation users.');}finally{setLoading(false);}};
  useEffect(()=>{load();},[]);
  const tabs=['All users','Residents','Employees','Reception & security'];
  const visible=people.filter(p=>{const match=tab==='All users'||(tab==='Residents'&&p.category==='Resident')||(tab==='Employees'&&p.category==='Employee')||(tab==='Reception & security'&&['Reception','Security'].includes(p.category));return match&&`${p.fullName} ${p.category} ${p.email} ${p.phone||''}`.toLowerCase().includes(query.toLowerCase());});
  const counts={'All users':people.length,Residents:people.filter(p=>p.category==='Resident').length,Employees:people.filter(p=>p.category==='Employee').length,'Reception & security':people.filter(p=>['Reception','Security'].includes(p.category)).length};
  const submit=async e=>{e.preventDefault();setSaving(true);setError('');try{const data=await vmsApi('/organisation-users',{method:'POST',body:JSON.stringify(form)});setActivation({url:data.activationUrl,name:data.person.fullName,email:data.person.email,expires:data.expiresInHours});setShowForm(false);setForm({fullName:'',role:'resident',email:'',phone:'',relationship:'',location:''});await load();}catch(err){setError(err.message||'Unable to invite this person.');}finally{setSaving(false);}};
  const resend=async person=>{try{const data=await vmsApi(`/organisation-users/resend/${person.id}`,{method:'POST'});setActivation({url:data.activationUrl,name:person.fullName,email:person.email,expires:data.expiresInHours});}catch(e){setError(e.message);}};
  return <div className="page-content people-page">
    <PageTitle eyebrow="PEOPLE MANAGEMENT" title="People & organisation" description="Manage residents, employees, receptionists and security personnel within this organisation." action={<button className="button button-primary" onClick={()=>setShowForm(true)}><Plus size={16}/> Add a person</button>}/>
    <div className="people-intro-strip"><div className="people-intro-icon"><ShieldCheck size={21}/></div><div><strong>One organisation. Clearly assigned access.</strong><p>New users activate their own accounts and create their own passwords using a secure, time-limited link.</p></div><span className="people-demo-tag">LIVE DIRECTORY</span></div>
    <div className="people-summary-grid"><StatCard label="Total people" value={String(counts['All users']).padStart(2,'0')} note="Across this organisation" icon={Users} tone="purple"/><StatCard label="Residents" value={String(counts.Residents).padStart(2,'0')} note="Households & hosts" icon={Home} tone="blue"/><StatCard label="Employees" value={String(counts.Employees).padStart(2,'0')} note="Departments & hosts" icon={Building2} tone="green"/><StatCard label="Gate team" value={String(counts['Reception & security']).padStart(2,'0')} note="Reception & security" icon={ShieldCheck} tone="amber"/></div>
    <section className="panel people-panel"><div className="people-panel-heading"><div><h2>Organisation directory</h2><p>Only users belonging to this organisation are shown.</p></div><span className="application-total">{visible.length} records</span></div><div className="people-toolbar"><div className="search-box people-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search name, email or phone..."/></div><button className="button button-outline" onClick={load}><RefreshCw size={14}/> Refresh</button></div><div className="people-tabs">{tabs.map(item=><button key={item} className={`people-tab ${tab===item?'selected':''}`} onClick={()=>setTab(item)}>{item}<span>{counts[item]}</span></button>)}</div>
    {error&&<div className="notice notice-warning">{error}</div>}{loading?<div className="empty-state">Loading organisation users…</div>:<div className="table-wrap people-table-wrap"><table className="people-table"><thead><tr><th>PERSON</th><th>TYPE</th><th>CONTACT</th><th>ACCESS</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>{visible.map(person=><tr key={person.id}><td><div className="visitor-cell"><div className="visitor-avatar avatar-0">{person.fullName.split(' ').map(x=>x[0]).slice(0,2).join('').toUpperCase()}</div><div className="people-name-cell"><strong>{person.fullName}</strong><small>{person.email}</small></div></div></td><td>{person.category}</td><td>{person.phone||'—'}</td><td><span className="people-access">{person.access}</span></td><td><span className={`people-status ${person.status==='Active'?'active':'invited'}`}><i/>{person.status}</span></td><td>{person.status==='Invited'?<button className="text-button" onClick={()=>resend(person)}>Resend activation <Send size={13}/></button>:<span>—</span>}</td></tr>)}</tbody></table>{!visible.length&&<div className="empty-state">No organisation users found.</div>}</div>}
    <div className="applications-footer"><span>Showing {visible.length} of {people.length} organisation users</span><span><Info size={13}/> Accounts and roles are managed by your organisation</span></div></section>
    <div className="people-guidance-grid"><div className="panel people-guidance-card"><div className="people-guidance-icon"><Home size={19}/></div><div><strong>Residential organisations</strong><p>Residents can be configured as hosts and linked to verified households.</p></div></div><div className="panel people-guidance-card"><div className="people-guidance-icon"><Building2 size={19}/></div><div><strong>Corporate organisations</strong><p>Employees can be assigned to departments and authorised to host visitors.</p></div></div></div>
    {showForm&&<div className="application-modal-backdrop" onClick={()=>setShowForm(false)}><section className="application-drawer people-drawer" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}><div className="drawer-header"><div><span className="result-kicker">ORGANISATION DIRECTORY</span><h2>Add a person</h2></div><button className="icon-button" onClick={()=>setShowForm(false)}><X size={19}/></button></div><p className="people-form-intro">Create an organisation account. The person will receive a secure activation link to set their own password.</p><form className="people-form" onSubmit={submit}><label>Full name<input required value={form.fullName} onChange={e=>setForm({...form,fullName:e.target.value})} placeholder="Enter full name"/></label><label>Person type<select value={form.role} onChange={e=>setForm({...form,role:e.target.value})}><option value="resident">Resident</option><option value="employee">Employee</option><option value="receptionist">Reception</option><option value="security">Security</option></select></label><label>Email address<input required type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="name@example.com"/></label><label>Phone number<input value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} placeholder="+234..."/></label><div className="people-permission-note"><ShieldCheck size={16}/><span>The user will remain invited until they activate their account. They choose their own password; the administrator never sees it.</span></div>{error&&<div className="notice notice-warning">{error}</div>}<div className="people-form-actions"><button type="button" className="button button-quiet" onClick={()=>setShowForm(false)}>Cancel</button><button type="submit" className="button button-primary" disabled={saving}>{saving?'Creating invitation…':<><Plus size={15}/> Add person</>}</button></div></form></section></div>}
    {activation&&<div className="application-modal-backdrop" onClick={()=>setActivation(null)}><section className="application-drawer people-drawer" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}><div className="drawer-header"><div><span className="result-kicker">ACCOUNT ACTIVATION</span><h2>Invitation created</h2></div><button className="icon-button" onClick={()=>setActivation(null)}><X size={19}/></button></div><div className="notice notice-warning">Email delivery is not configured yet. Copy this private activation link and send it directly to {activation.name} ({activation.email}). It expires in {activation.expires} hours and can only be used once.</div><label className="field-label">SECURE ACTIVATION LINK</label><div className="share-link-row"><input readOnly value={activation.url}/><button className="button button-outline" onClick={()=>navigator.clipboard?.writeText(activation.url)}><Copy size={15}/> Copy</button></div><p className="drawer-help">The user opens the link, creates a password of at least 12 characters, and can then sign in with their email address.</p><button className="button button-primary full-width" onClick={()=>setActivation(null)}>Done</button></section></div>}
  </div>;
}

function makeVisitReference() {
  const next = String(8426 + demoApplications.length).padStart(6, '0');
  return `VMS-2026-${next}`;
}

function HostInvitationPage({ hostType }) {
  const isResident = hostType === 'resident';
  const isAdmin = hostType === 'admin';
  const destination = isResident ? 'Block A, Apartment 12' : isAdmin ? 'Organisation / Admin destination' : 'Head Office';
  const [form, setForm] = useState({ visitor: '', phone: '', email: '', purpose: '', arrivalDate: '', arrivalTime: '', vehicleType: 'No vehicle', plate: '', make: '', model: '', colour: '' });
  const [created, setCreated] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const update = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const submit = async event => {
    event.preventDefault();
    setError('');
    if (!form.visitor.trim() || !form.phone.trim() || !form.purpose.trim() || !form.arrivalDate || !form.arrivalTime) {
      setError('Complete the visitor name, phone, purpose and expected arrival details.'); return;
    }
    if (form.vehicleType !== 'No vehicle' && !form.plate.trim()) { setError('Enter the vehicle registration number.'); return; }
    setSaving(true);
    try {
      const arrival = new Date(`${form.arrivalDate}T${form.arrivalTime}:00`);
      if (Number.isNaN(arrival.getTime())) throw new Error('Enter a valid expected arrival date and time.');
      const vehicle = form.vehicleType === 'No vehicle' ? undefined : {
        plate: form.plate.trim().toUpperCase(), make: form.make.trim(), model: form.model.trim(), colour: form.colour.trim()
      };
      const payload = await vmsApi('/invitations', {
        method: 'POST',
        body: JSON.stringify({
          visitorName: form.visitor.trim(), visitorPhone: form.phone.trim(),
          visitorEmail: form.email.trim(), purpose: form.purpose.trim(),
          expectedArrival: arrival.toISOString(), destination, ...(vehicle ? { vehicle } : {})
        })
      });
      setCreated({
        visitor: form.visitor.trim(), reference: payload.invitation.reference,
        link: payload.registrationUrl, expiresAt: payload.invitation.expiresAt
      });
    } catch (err) { setError(err.message || 'Unable to create invitation. Please sign in and try again.'); }
    finally { setSaving(false); }
  };
  return <div className="page-content"><PageTitle eyebrow={isAdmin ? 'ORGANISATION ADMIN' : isResident ? 'RESIDENT PORTAL' : 'EMPLOYEE PORTAL'} title="Invite a visitor" description="Create a secure invitation so your visitor can complete registration before travelling." action={<NavLink to={isAdmin ? '/admin' : isResident ? '/resident' : '/employee'} className="button button-outline">Back to dashboard</NavLink>}/>
    <div className="invitation-layout"><section className="panel invitation-panel"><div className="invitation-panel-heading"><div className="invitation-icon"><Send size={20}/></div><div><h2>Visitor invitation details</h2><p>The visitor will receive a unique, time-limited registration link.</p></div></div>
      {created ? <div className="invitation-created"><div className="created-check"><CheckCircle2 size={24}/></div><h2>Invitation created</h2><p>{created.visitor} can now complete registration using the secure invitation link. The visit is not approved yet.</p><div className="created-reference"><small>INVITATION REFERENCE</small><strong>{created.reference}</strong></div><label className="field-label">SHARE REGISTRATION LINK</label><div className="share-link-row"><input readOnly value={created.link}/><button className="button button-outline" onClick={() => navigator.clipboard?.writeText(created.link)}><Copy size={15}/> Copy</button></div><div className="notice notice-warning"><Info size={16}/> Link expiry: {new Date(created.expiresAt).toLocaleString()}. The visitor must complete registration and receive your approval before travelling.</div><div className="invitation-form-actions"><button className="button button-outline" onClick={() => {setCreated(null);setForm({ visitor:'',phone:'',email:'',purpose:'',arrivalDate:'',arrivalTime:'',vehicleType:'No vehicle',plate:'',make:'',model:'',colour:''});}}>Create another invitation</button><NavLink className="button button-primary" to={isAdmin ? '/admin' : isResident ? '/resident' : '/employee'}>Return to dashboard</NavLink></div></div> : <form className="invitation-form" onSubmit={submit}>
        <div className="form-section-title">VISITOR INFORMATION</div>
        <label>Visitor full name<input value={form.visitor} onChange={e=>update('visitor',e.target.value)} placeholder="Enter visitor's full name" required/></label>
        <label>Phone number<input value={form.phone} onChange={e=>update('phone',e.target.value)} placeholder="e.g. +234 803 000 0000" required/></label>
        <label>Email address <span className="optional-label">Optional</span><input type="email" value={form.email} onChange={e=>update('email',e.target.value)} placeholder="visitor@example.com"/></label>
        <label>Purpose of visit<input value={form.purpose} onChange={e=>update('purpose',e.target.value)} placeholder="e.g. Personal visit or business meeting" required/></label>
        <div className="form-section-title">EXPECTED ARRIVAL</div>
        <label>Arrival date<input type="date" value={form.arrivalDate} onChange={e=>update('arrivalDate',e.target.value)} required/></label>
        <label>Arrival time<input type="time" value={form.arrivalTime} onChange={e=>update('arrivalTime',e.target.value)} required/></label>
        <div className="form-section-title">VEHICLE DETAILS</div>
        <label>Arrival method<select value={form.vehicleType} onChange={e=>update('vehicleType',e.target.value)}><option>No vehicle</option><option>Private car</option><option>Taxi / ride-hailing</option><option>Motorcycle</option><option>Commercial vehicle</option></select></label>
        {form.vehicleType !== 'No vehicle' && <><label>Vehicle registration<input value={form.plate} onChange={e=>update('plate',e.target.value)} placeholder="e.g. ABC-123-XY" required/></label><label>Make<input value={form.make} onChange={e=>update('make',e.target.value)} placeholder="Toyota"/></label><label>Model<input value={form.model} onChange={e=>update('model',e.target.value)} placeholder="Camry"/></label><label>Colour<input value={form.colour} onChange={e=>update('colour',e.target.value)} placeholder="Black"/></label></>}
        <div className="invitation-policy"><ShieldCheck size={17}/><span>Creating an invitation does not approve entry. Your visitor must complete registration and you must approve the submitted application before travelling.</span></div>
        {error && <div className="notice notice-warning">{error}</div>}
        <div className="invitation-form-actions"><button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Creating invitation…' : <><Send size={15}/> Create visitor invitation</>}</button></div>
      </form>}</section>
      <aside className="invitation-side"><section className="panel invitation-side-card"><div className="invitation-icon"><MessageCircle size={20}/></div><h3>Share the invitation</h3><p>Copy the secure registration link and share it through WhatsApp, SMS or email.</p><div className="info-step"><span>1</span><div><strong>Visitor opens the link</strong><small>The server validates the invitation and expiry.</small></div></div><div className="info-step"><span>2</span><div><strong>Visitor completes registration</strong><small>The visitor provides personal details, photograph and vehicle information.</small></div></div><div className="info-step"><span>3</span><div><strong>You approve the application</strong><small>Only after approval can the system issue an access pass.</small></div></div></section></aside>
    </div>
  </div>;
}

function AccountActivationPage() {
  const token=new URLSearchParams(window.location.search).get('token')||''; const [password,setPassword]=useState(''); const [confirm,setConfirm]=useState(''); const [busy,setBusy]=useState(false); const [error,setError]=useState(''); const [success,setSuccess]=useState('');
  const submit=async e=>{e.preventDefault();setError('');if(password.length<12){setError('Use a password with at least 12 characters.');return;}if(password!==confirm){setError('The passwords do not match.');return;}setBusy(true);try{const result=await vmsApi('/activation',{method:'POST',body:JSON.stringify({token,password})});setSuccess(result.message);}catch(err){setError(err.message||'Unable to activate this account.');}finally{setBusy(false);}};
  return <div className="vms-login-screen"><div className="vms-login-decoration" aria-hidden="true"><span/><span/><span/></div><div className="vms-login-card"><div className="vms-login-brand"><Brand/><span className="vms-login-secure"><ShieldCheck size={14}/> SECURE SETUP</span></div><div className="vms-login-heading"><div className="vms-login-icon"><ShieldCheck size={25}/></div><p className="eyebrow">ACCOUNT ACTIVATION</p><h1>Activate your account</h1><p>Create your personal password to access your organisation's VisitorsMS workspace.</p></div>{success?<><div className="notice notice-success">{success}</div><NavLink className="button button-primary full-width" to="/login">Go to sign in</NavLink></>:!token?<div className="notice notice-warning">This activation link is incomplete. Ask your organisation administrator to send a new link.</div>:<form className="vms-login-form" onSubmit={submit}><label>Create password<input type="password" autoComplete="new-password" minLength={12} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 12 characters"/></label><label>Confirm password<input type="password" autoComplete="new-password" minLength={12} required value={confirm} onChange={e=>setConfirm(e.target.value)} placeholder="Enter password again"/></label><p className="drawer-help">Your password is private. Your administrator cannot view it.</p>{error&&<div className="notice notice-warning">{error}</div>}<button className="button button-primary vms-login-submit" disabled={busy}>{busy?'Activating account…':'Activate account'}</button></form>}</div><p className="vms-login-copyright">VisitorsMS · Visitor Management Platform</p></div>;
}

function VisitorApplyPage() {
  const params = new URLSearchParams(window.location.search);
  const inviteToken = params.get('invite') || '';
  const [invitation, setInvitation] = useState(null);
  const [loadingInvite, setLoadingInvite] = useState(true);
  const [form, setForm] = useState({ visitor: '', phone: '', email: '', address: '', identificationType: '', vehicleType: 'No vehicle', plate: '', make: '', model: '', colour: '' });
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [profileMessage, setProfileMessage] = useState('');
  const [submitted, setSubmitted] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const update = (key, value) => setForm(current => ({ ...current, [key]: value }));

  useEffect(() => {
    let active = true;
    if (!inviteToken) { setError('Open the unique invitation link sent by your host.'); setLoadingInvite(false); return; }
    vmsApi(`/invitations/validate/${encodeURIComponent(inviteToken)}`)
      .then(payload => {
        if (!active) return;
        setInvitation(payload.invitation);
        setForm(current => ({
          ...current, visitor: payload.invitation.visitorName || '',
          phone: payload.invitation.visitorPhone || '', email: payload.invitation.visitorEmail || '',
          vehicleType: payload.invitation.vehiclePlate ? 'Private car' : 'No vehicle',
          plate: payload.invitation.vehiclePlate || '', make: payload.invitation.vehicleMake || '',
          model: payload.invitation.vehicleModel || '', colour: payload.invitation.vehicleColour || ''
        }));
      })
      .catch(err => { if (active) setError(err.message || 'This invitation is invalid or expired.'); })
      .finally(() => { if (active) setLoadingInvite(false); });
    return () => { active = false; };
  }, [inviteToken]);

  const findProfile = async () => {
    setProfileMessage('');
    try {
      const payload = await vmsApi('/visitor/profile-lookup', {
        method: 'POST', body: JSON.stringify({ invitationToken: inviteToken, phone: form.phone.trim() })
      });
      const profile = payload.profile;
      setForm(current => ({ ...current, visitor: profile.fullName || current.visitor, email: profile.email || '', address: profile.address || '', identificationType: profile.identificationType || '' }));
      setProfileMessage('A verified profile was found for this organisation. Please upload a current photograph again for this visit.');
    } catch (err) { setProfileMessage(err.message || 'No reusable verified profile was found. Complete your details below.'); }
  };

  const handlePhoto = event => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Upload a JPG, PNG or WEBP photograph.'); event.target.value = ''; return; }
    if (file.size > 2 * 1024 * 1024) { setError('The photograph must be 2 MB or smaller.'); event.target.value = ''; return; }
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
    setError('');
  };

  const submit = async event => {
    event.preventDefault();
    setError('');
    if (!invitation || !inviteToken) { setError('A valid invitation is required. Ask your host to resend the link.'); return; }
    if (!photoFile) { setError('Please upload a clear visitor photograph.'); return; }
    if (form.vehicleType !== 'No vehicle' && !form.plate.trim()) { setError('Enter the vehicle registration number.'); return; }
    setSaving(true);
    try {
      const vehicles = form.vehicleType === 'No vehicle' ? [] : [{
        plate: form.plate.trim().toUpperCase(), make: form.make.trim(), model: form.model.trim(), colour: form.colour.trim()
      }];
      const body = new FormData();
      body.append('invitationToken', inviteToken);
      body.append('fullName', form.visitor.trim());
      body.append('phone', form.phone.trim());
      body.append('email', form.email.trim());
      body.append('address', form.address.trim());
      body.append('identificationType', form.identificationType);
      body.append('vehicles', JSON.stringify(vehicles));
      body.append('photo', photoFile);
      const payload = await vmsApi('/visitor/registrations', { method: 'POST', body });
      setSubmitted(payload.application);
    } catch (err) { setError(err.message || 'Unable to submit registration. Please try again.'); }
    finally { setSaving(false); }
  };

  return <div className="page-content visitor-self-service">
    <PageTitle eyebrow="VISITOR SELF-SERVICE" title="Complete your visitor registration" description="Your host has invited you to register. Complete your profile and upload a photograph before submitting."/>
    {loadingInvite ? <section className="panel visitor-status-panel"><div className="empty-state">Validating your secure invitation…</div></section>
    : submitted ? <section className="panel visitor-submitted-card">
      <div className="created-check"><CheckCircle2 size={25}/></div><h2>Registration submitted</h2>
      <p>Your application has been sent to {invitation?.hostName || 'your host'} for approval. Please wait for confirmation before travelling.</p>
      <div className="created-reference"><small>APPLICATION REFERENCE</small><strong>{submitted.reference}</strong></div>
      <div className="notice notice-warning"><Clock3 size={16}/> Status: Awaiting host approval. No QR code or access PIN has been issued yet.</div>
      <NavLink className="button button-primary" to={`/visitor/status?ref=${encodeURIComponent(submitted.reference)}`}>Track application status</NavLink>
    </section> : <div className="visitor-form-layout">
      <section className="panel visitor-form-panel">
        <div className="invitation-panel-heading"><div className="invitation-icon"><ClipboardList size={20}/></div><div><h2>Visitor details</h2><p>{invitation ? `Invitation from ${invitation.hostName} · ${invitation.organisationName}` : 'Invitation details unavailable'}</p></div></div>
        {invitation && <div className="notice notice-neutral"><Info size={16}/> Reference: {invitation.reference}. Purpose: {invitation.purpose}. Expected arrival: {new Date(invitation.expectedArrival).toLocaleString()}.</div>}
        {error && !invitation && <div className="notice notice-warning"><AlertCircle size={16}/>{error}</div>}
        {invitation && <form className="invitation-form" onSubmit={submit}>
          <div className="form-section-title">FIND YOUR SAVED PROFILE</div>
          <label className="profile-phone-field">Phone number<input value={form.phone} readOnly required/></label>
          <div className="profile-lookup-action"><button className="button button-outline" type="button" onClick={findProfile}><Search size={15}/> Find my verified profile</button></div>
          {profileMessage && <div className="notice notice-neutral profile-message"><Info size={16}/> {profileMessage}</div>}
          <div className="form-section-title">PERSONAL PROFILE</div>
          <label>Full name<input value={form.visitor} onChange={e=>update('visitor',e.target.value)} required/></label>
          <label>Email address <span className="optional-label">Optional</span><input type="email" value={form.email} onChange={e=>update('email',e.target.value)}/></label>
          <label className="profile-wide-field">Residential address <span className="optional-label">Optional</span><input value={form.address} onChange={e=>update('address',e.target.value)}/></label>
          <label>Identification type <span className="optional-label">Optional</span><select value={form.identificationType} onChange={e=>update('identificationType',e.target.value)}><option value="">Select identification</option><option value="National ID">National ID</option><option value="Driver's licence">Driver's licence</option><option value="International passport">International passport</option><option value="Voter's card">Voter's card</option><option value="Other">Other</option></select></label>
          <div className="form-section-title">VISITOR PHOTOGRAPH</div>
          <div className="visitor-photo-capture">
            <div className="visitor-photo-preview">{photoPreview ? <img src={photoPreview} alt="Visitor photograph preview"/> : <div><Camera size={28}/><small>No photograph selected</small></div>}</div>
            <label className="button button-outline photo-upload-button"><Camera size={15}/> Choose photograph<input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhoto} hidden/></label>
            <small>JPG, PNG or WEBP. Maximum size 2 MB.</small>
          </div>
          <div className="form-section-title">VEHICLE DETAILS</div>
          <label>Arrival method<select value={form.vehicleType} onChange={e=>update('vehicleType',e.target.value)}><option>No vehicle</option><option>Private car</option><option>Taxi / ride-hailing</option><option>Motorcycle</option><option>Commercial vehicle</option></select></label>
          {form.vehicleType !== 'No vehicle' && <><label>Vehicle registration<input value={form.plate} onChange={e=>update('plate',e.target.value)} required/></label><label>Make<input value={form.make} onChange={e=>update('make',e.target.value)}/></label><label>Model<input value={form.model} onChange={e=>update('model',e.target.value)}/></label><label>Colour<input value={form.colour} onChange={e=>update('colour',e.target.value)}/></label></>}
          <div className="invitation-policy"><ShieldCheck size={17}/><span>Submitting does not grant entry. Your host must approve this visit. Your photograph is stored in private server storage and the profile remains specific to this organisation.</span></div>
          {error && <div className="notice notice-warning">{error}</div>}
          <div className="invitation-form-actions"><button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Submitting registration…' : <><Send size={15}/> Submit registration</>}</button></div>
        </form>}
      </section>
      <aside className="panel invitation-side-card visitor-help-card"><div className="invitation-icon"><ShieldCheck size={20}/></div><h3>What happens next?</h3><div className="info-step"><span>1</span><div><strong>Submit your details</strong><small>Your information and photograph are securely saved.</small></div></div><div className="info-step"><span>2</span><div><strong>Host reviews your request</strong><small>Your host receives the application for approval.</small></div></div><div className="info-step"><span>3</span><div><strong>Receive an access pass</strong><small>A QR code and PIN can be issued only after approval.</small></div></div></aside>
    </div>}
  </div>;
}

function VisitorStatusPage() {
  const params = new URLSearchParams(window.location.search);
  const [reference, setReference] = useState(params.get('ref') || '');
  const [phone, setPhone] = useState('');
  const [record, setRecord] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const lookup = async event => {
    event?.preventDefault();
    setError(''); setRecord(null);
    if (!reference.trim() || !phone.trim()) { setError('Enter both your application reference and phone number.'); return; }
    setLoading(true);
    try {
      const payload = await vmsApi('/visitor/application-status', { method: 'POST', body: JSON.stringify({ reference: reference.trim(), phone: phone.trim() }) });
      const a = payload.application;
      setRecord({
        reference: a.reference, visitor: a.visitor_name, purpose: a.purpose,
        destination: a.destination, arrival: a.expected_arrival,
        approval: a.approval_status, visitStatus: a.visit_status,
        organisation: a.organisation_name
      });
    } catch (err) { setError(err.message || 'No matching application was found.'); }
    finally { setLoading(false); }
  };
  const approvalLabel = record?.approval === 'approved' ? 'Approved' : record?.approval === 'rejected' ? 'Rejected' : record?.approval === 'more_info' ? 'More information required' : 'Awaiting approval';
  return <div className="page-content visitor-self-service"><PageTitle eyebrow="VISITOR SELF-SERVICE" title="Check your application status" description="Use your application reference and phone number to view the latest status."/><section className="panel visitor-status-panel"><form onSubmit={lookup}><label>Application reference<input value={reference} onChange={e=>setReference(e.target.value)} placeholder="VMS-2026-008426" required/></label><label>Phone number<input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Phone number used during registration" required/></label><button className="button button-primary" type="submit" disabled={loading}><SearchCheck size={16}/>{loading ? ' Checking…' : ' Check status'}</button></form>{error && <div className="notice notice-warning">{error}</div>}{record && <div className="visitor-status-result"><div className="drawer-status-row"><strong>{record.visitor}</strong><Status>{approvalLabel}</Status></div><p>{record.reference} · {record.organisation}</p><p>Host destination: {record.destination || '—'}</p><p>Purpose: {record.purpose}</p><p>Expected arrival: {record.arrival ? new Date(record.arrival).toLocaleString() : '—'}</p>{record.approval === 'approved' ? <div className="notice notice-success"><BadgeCheck size={16}/> Your visit has been approved. Retrieve your access pass using the secure pass retrieval process when enabled.</div> : record.approval === 'rejected' ? <div className="notice notice-warning"><XCircle size={16}/> This visit was not approved. Contact your host if you need clarification.</div> : <div className="notice notice-warning"><Clock3 size={16}/> Please wait for your host's decision. Do not travel before approval.</div>}</div>}</section></div>;
}

function VisitorPassesPage() {
  const params = new URLSearchParams(window.location.search);
  const [reference, setReference] = useState(params.get('ref') || '');
  const [phone, setPhone] = useState('');
  const [record, setRecord] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const lookup = async event => {
    event?.preventDefault();
    setError(''); setRecord(null);
    if (!reference.trim() || !phone.trim()) { setError('Enter both your application reference and phone number.'); return; }
    setLoading(true);
    try {
      const payload = await vmsApi('/visitor/access-pass', { method: 'POST', body: JSON.stringify({ reference: reference.trim(), phone: phone.trim() }) });
      if (!payload.accessPass?.qrPayload || !payload.accessPass?.accessPin) throw new Error('The server did not return complete access-pass credentials. Please try again.');
      setRecord({ ...payload.application, ...payload.accessPass });
    } catch (err) { setError(err.message || 'Unable to retrieve your access pass.'); }
    finally { setLoading(false); }
  };
  return <div className="page-content visitor-self-service"><PageTitle eyebrow="VISITOR SELF-SERVICE" title="My access passes" description="Access passes are available only after your host approves your completed application."/><section className="panel visitor-status-panel"><form onSubmit={lookup}><label>Application reference<input value={reference} onChange={e=>setReference(e.target.value)} placeholder="VMS-2026-008421" required/></label><label>Phone number<input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Phone number used during registration" required/></label><button className="button button-primary" type="submit" disabled={loading}><QrCode size={16}/>{loading ? ' Retrieving pass…' : ' Retrieve access pass'}</button></form>{error && <div className="notice notice-warning">{error}</div>}{record && <div className="access-pass-preview"><div className="pass-brand"><ShieldCheck size={18}/> VisitorsMS · Approved access</div><span className="result-kicker">DIGITAL VISITOR PASS</span><h2>{record.visitorName}</h2><strong>{record.reference}</strong><p>Host: {record.hostName} · {record.destination || '—'}</p><p>{record.organisationName} · Arrival: {record.expectedArrival ? new Date(record.expectedArrival).toLocaleString() : '—'}</p><div className="pass-qr-placeholder"><QRCodeSVG value={record.qrPayload} size={190} level="H" includeMargin/><small>Present this QR code at the gate</small></div><div className="pass-pin"><small>ACCESS PIN</small><strong>{record.accessPin}</strong></div><div className="notice notice-neutral"><Info size={15}/> Keep this pass private. Retrieving it again will issue new credentials and invalidate the previous QR code and PIN.</div></div>}</section></div>;
}

function PortalLandingPage({ portal, section = 'overview' }) {
  const definitions = {
    security: { title: 'Gate operations', eyebrow: 'SECURITY PORTAL', description: 'Verify approved visitors and record movements at your assigned access point.', cards: [{ icon: ScanLine, title: 'Scan visitor QR', detail: 'Retrieve an approved visit pass.', path: '/security/scanner' }, { icon: KeyRound, title: 'Verify access PIN', detail: 'Find a visit using its access PIN.', path: '/security/pin' }, { icon: Users, title: 'Current visitors', detail: 'Review visitors recorded as inside.', path: '/security/current-visitors' }, { icon: FileClock, title: 'Gate movement log', detail: 'Review check-in and check-out activity.', path: '/security/history' }] },
    reception: { title: 'Reception workspace', eyebrow: 'RECEPTIONIST PORTAL', description: 'Assist visitors, locate visit requests and contact hosts when approval is required.', cards: [{ icon: ScanLine, title: 'Scan visitor QR', detail: 'Scan an approved pass and retrieve the visit application.', path: '/reception/scanner' }, { icon: KeyRound, title: 'Verify access PIN', detail: 'Retrieve a visit using the visitor’s separate access PIN.', path: '/reception/pin' }, { icon: Plus, title: 'Register walk-in visitor', detail: 'Capture visitor details and notify the host for approval.', path: '/reception/register' }, { icon: Search, title: 'Find an application', detail: 'Look up a pre-registered visitor.', path: '/reception/lookup' }, { icon: Users, title: 'Current visitors', detail: 'View visits currently recorded as inside.', path: '/reception/current-visitors' }, { icon: MessageCircle, title: 'Host responses', detail: 'Follow up on visitor requests awaiting a host decision.', path: '/reception/pending' }, { icon: FileClock, title: 'Reception log', detail: 'Review front-desk registration activity.', path: '/reception/history' }] },
    visitor: { title: 'Welcome to visitor access', eyebrow: 'VISITOR SELF-SERVICE', description: 'Complete your registration before travelling, track your host approval and retrieve your access pass when approved.', cards: [{ icon: ClipboardList, title: 'Apply to visit', detail: 'Submit your details, host and expected arrival.', path: '/visitor/apply' }, { icon: SearchCheck, title: 'Check application status', detail: 'See whether your host has made a decision.', path: '/visitor/status' }, { icon: QrCode, title: 'My access passes', detail: 'View the access pass issued for an approved visit.', path: '/visitor/passes' }] },
    superAdmin: { title: 'Platform administration', eyebrow: 'SUPER ADMIN PORTAL', description: 'Oversee organisations, subscriptions, platform users and service performance.', cards: [{ icon: Building2, title: 'Organisations', detail: 'Onboard and manage estate and corporate tenants.', path: '/super-admin/organisations' }, { icon: ClipboardList, title: 'Subscriptions', detail: 'Manage plans, renewals and subscription status.', path: '/super-admin/subscriptions' }, { icon: Users, title: 'Platform users', detail: 'Review platform-wide accounts and access.', path: '/super-admin/users' }, { icon: Activity, title: 'Revenue & analytics', detail: 'Monitor platform activity and revenue.', path: '/super-admin/analytics' }] },
  };
  const config = definitions[portal];
  if (!config) return <PlaceholderPage title="Workspace"/>;
  return <div className="page-content portal-landing-page"><PageTitle eyebrow={config.eyebrow} title={config.title} description={config.description}/><div className="portal-notice"><ShieldCheck size={20}/><div><strong>Dedicated {portal === 'superAdmin' ? 'platform' : 'role'} workspace</strong><p>This portal presents only the tools relevant to this role. Access to data and actions will be enforced by the authenticated backend.</p></div></div><div className="portal-action-grid">{config.cards.map(card => <NavLink className="panel portal-action-card" to={card.path} key={card.path}><span className="portal-action-icon"><card.icon size={21}/></span><strong>{card.title}</strong><p>{card.detail}</p><span className="portal-action-link">Open workspace <ChevronRight size={14}/></span></NavLink>)}</div><div className="portal-demo-note"><Info size={15}/> Frontend portal layout demonstration. Login, role verification and tenant-level API enforcement are part of backend integration.</div></div>;
}

function PlaceholderPage({ title }) {
  return <div className="page-content"><PageTitle eyebrow="WORKSPACE" title={title} description={`Manage and review ${title.toLowerCase()} for your organisation.`}/><div className="panel placeholder-panel"><div className="placeholder-icon"><ClipboardList size={25}/></div><h2>{title} workspace</h2><p>This screen is part of the application shell. We will implement its data, actions and permissions in the relevant development milestone.</p></div></div>;
}

function LoginPage({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tenantSlug, setTenantSlug] = useState('greenfield-estate');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async event => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const response = await fetch(`${VMS_API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password, tenantSlug: tenantSlug.trim().toLowerCase() })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `Sign-in failed (${response.status}).`);
      if (!payload.accessToken || !payload.user) throw new Error('The server returned an incomplete sign-in response.');
      sessionStorage.setItem(VMS_TOKEN_KEY, payload.accessToken);
      onLogin(payload.user);
    } catch (err) {
      setError(err.message || 'Unable to connect to VisitorsMS. Check that the backend is running.');
    } finally {
      setBusy(false);
    }
  };
  return <div className="vms-login-screen">
    <div className="vms-login-decoration" aria-hidden="true"><span/><span/><span/></div>
    <div className="vms-login-card">
      <div className="vms-login-brand"><Brand/><span className="vms-login-secure"><ShieldCheck size={14}/> SECURE ACCESS</span></div>
      <div className="vms-login-heading"><div className="vms-login-icon"><ShieldCheck size={25}/></div><p className="eyebrow">GREENFIELD ESTATE</p><h1>Welcome back</h1><p>Sign in to manage visitor access and organisation activity.</p></div>
      <form className="vms-login-form" onSubmit={submit}>
        <label>Organisation ID<input value={tenantSlug} onChange={e => setTenantSlug(e.target.value)} autoComplete="organization" required placeholder="greenfield-estate"/></label>
        <label>Email address<input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" required placeholder="you@example.com"/></label>
        <label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required placeholder="Enter your password"/></label>
        {error && <div className="vms-login-error" role="alert"><AlertCircle size={16}/>{error}</div>}
        <button className="button button-primary vms-login-submit" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in securely'} {!busy && <ChevronRight size={17}/>}</button>
      </form>
      <div className="vms-login-foot"><ShieldCheck size={14}/> Your connection is protected. Your session ends when you sign out or close this browser tab.</div>
    </div>
    <p className="vms-login-copyright">VisitorsMS · Visitor Management Platform</p>
  </div>;
}

function App() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [authUser, setAuthUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const location = useLocation();
  const navigate = useNavigate();
  const path = location.pathname;

  useEffect(() => {
    let active = true;
    const token = sessionStorage.getItem(VMS_TOKEN_KEY);
    if (!token) { setAuthChecking(false); return () => { active = false; }; }
    fetch(`${VMS_API_BASE}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async response => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || 'Session expired.');
        if (active) setAuthUser(payload.user);
      })
      .catch(() => { sessionStorage.removeItem(VMS_TOKEN_KEY); if (active) setAuthUser(null); })
      .finally(() => { if (active) setAuthChecking(false); });
    return () => { active = false; };
  }, []);

  const logout = () => {
    sessionStorage.removeItem(VMS_TOKEN_KEY);
    setAuthUser(null);
    navigate('/login', { replace: true });
  };
  const handleLogin = user => { setAuthUser(user); navigate(getHomePathForRole(user?.role), { replace: true }); };
  const publicVisitorRoute = path === '/visitor' || path.startsWith('/visitor/');
  if (path === '/activate') return <AccountActivationPage/>;
  if (authChecking) return <div className="vms-auth-loading"><div className="vms-loading-mark"><ShieldCheck size={25}/></div><span>Checking your secure session…</span></div>;
  if (path === '/login') return authUser ? <Navigate to={getHomePathForRole(authUser.role)} replace/> : <LoginPage onLogin={handleLogin}/>;
  if (!authUser && !publicVisitorRoute) return <Navigate to="/login" replace state={{ from: path }}/>;
  if (publicVisitorRoute) {
    return <div className="app-shell portal-visitor"><Sidebar mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} portal="visitor"/><main className="main-area"><Header onMenu={() => setMobileOpen(true)} title="Visitor services" user={null}/><Routes>
      <Route path="/visitor" element={<PortalLandingPage portal="visitor"/>}/>
      <Route path="/visitor/apply" element={<VisitorApplyPage/>}/>
      <Route path="/visitor/status" element={<VisitorStatusPage/>}/>
      <Route path="/visitor/passes" element={<VisitorPassesPage/>}/>
      <Route path="*" element={<Navigate to="/visitor" replace/>}/>
    </Routes></main></div>;
  }
  const roleHomePath = getHomePathForRole(authUser?.role);
  if (roleHomePath === '/login') return <Navigate to="/login" replace/>;
  // A signed-in user may only enter the portal assigned to their active role.
  if (path === '/') return <Navigate to={roleHomePath} replace/>;
  if (!path.startsWith(roleHomePath)) return <Navigate to={roleHomePath} replace/>;
  const portal = path.startsWith('/resident') ? 'resident'
    : path.startsWith('/employee') ? 'employee'
    : path.startsWith('/security') ? 'security'
    : path.startsWith('/reception') ? 'reception'
    : path.startsWith('/visitor') ? 'visitor'
    : path.startsWith('/super-admin') ? 'superAdmin' : 'admin';
  const allItems = Object.values(portalNavigation).flatMap(groups => groups.flatMap(group => group.items));
  const title = allItems.find(item => item.path === path)?.label || (path === '/admin' ? 'Overview' : path === '/resident' ? 'Overview' : path === '/employee' ? 'Overview' : path === '/security' ? 'Gate overview' : path === '/reception' ? 'Reception overview' : path === '/visitor' ? 'Welcome' : path === '/super-admin' ? 'Platform overview' : 'Workspace');
  return <div className={`app-shell portal-${portal}`}><Sidebar mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} portal={portal}/><main className="main-area"><Header onMenu={() => setMobileOpen(true)} title={title} user={authUser} onLogout={logout}/><Routes>
    <Route path="/" element={<Navigate to={getHomePathForRole(authUser?.role)} replace/>}/>
    <Route path="/admin" element={<Dashboard/>}/>
    <Route path="/admin/applications" element={<ApplicationsPage/>}/>
    <Route path="/admin/people" element={<PeopleManagementPage/>}/>
    <Route path="/admin/invitations" element={<HostInvitationPage hostType="admin"/>}/>
    <Route path="/admin/current-visitors" element={<PlaceholderPage title="Current visitors"/>}/>
    <Route path="/admin/history" element={<PlaceholderPage title="Visit history"/>}/>
    <Route path="/admin/vehicles" element={<PlaceholderPage title="Vehicles"/>}/>
    <Route path="/admin/structure" element={<PlaceholderPage title="Departments & locations"/>}/>
    <Route path="/admin/reports" element={<PlaceholderPage title="Reports"/>}/>
    <Route path="/admin/permissions" element={<PlaceholderPage title="Roles & permissions"/>}/>
    <Route path="/admin/settings" element={<PlaceholderPage title="Settings"/>}/>
    <Route path="/resident" element={<HostDashboard hostType="resident"/>}/>
    <Route path="/resident/invitations" element={<HostInvitationPage hostType="resident"/>}/>
    <Route path="/resident/*" element={<HostDashboard hostType="resident"/>}/>
    <Route path="/employee" element={<HostDashboard hostType="employee"/>}/>
    <Route path="/employee/invitations" element={<HostInvitationPage hostType="employee"/>}/>
    <Route path="/employee/*" element={<HostDashboard hostType="employee"/>}/>
    <Route path="/security" element={<PortalLandingPage portal="security"/>}/>
    <Route path="/security/scanner" element={<ScannerPage/>}/>
    <Route path="/security/pin" element={<PinPage/>}/>
    <Route path="/security/*" element={<PlaceholderPage title="Gate operations"/>}/>
    <Route path="/reception" element={<ReceptionLivePage section="overview"/>}/>
    <Route path="/reception/scanner" element={<ScannerPage portal="reception"/>}/>
    <Route path="/reception/pin" element={<PinPage portal="reception"/>}/>
    <Route path="/reception/current-visitors" element={<ReceptionLivePage section="current-visitors"/>}/><Route path="/reception/pending" element={<ReceptionLivePage section="pending"/>}/><Route path="/reception/history" element={<ReceptionLivePage section="history"/>}/><Route path="/reception/lookup" element={<ReceptionLivePage section="lookup"/>}/><Route path="/reception/register" element={<ReceptionLivePage section="register"/>}/><Route path="/reception/*" element={<ReceptionLivePage section="overview"/>}/>
    <Route path="/visitor" element={<PortalLandingPage portal="visitor"/>}/>
    <Route path="/visitor/apply" element={<VisitorApplyPage/>}/>
    <Route path="/visitor/status" element={<VisitorStatusPage/>}/>
    <Route path="/visitor/passes" element={<VisitorPassesPage/>}/>
    <Route path="/visitor/*" element={<PlaceholderPage title="Visitor services"/>}/>
    <Route path="/super-admin" element={<PortalLandingPage portal="superAdmin"/>}/>
    <Route path="/super-admin/*" element={<PlaceholderPage title="Platform administration"/>}/>
    <Route path="/scanner" element={<Navigate to="/security/scanner" replace/>}/>
    <Route path="/pin-verification" element={<Navigate to="/security/pin" replace/>}/>
    <Route path="/applications" element={<Navigate to="/admin/applications" replace/>}/>
    <Route path="/people" element={<Navigate to="/admin/people" replace/>}/>
    <Route path="/employee-dashboard" element={<Navigate to="/employee" replace/>}/>
    <Route path="*" element={<PlaceholderPage title="Workspace"/>}/>
  </Routes></main></div>;
}


export default App;
