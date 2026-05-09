import { useState, useEffect, useCallback } from 'react';
import { Users, Activity, ShieldCheck, ShieldAlert, CreditCard, LayoutDashboard, Settings, RefreshCw, Key, AlertTriangle, FileText, Zap, Plus, Send, Copy, Check, Clock } from 'lucide-react';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, BarElement, ArcElement, Title, Tooltip, Legend, Filler } from 'chart.js';
import { Line, Bar, Doughnut } from 'react-chartjs-2';
import axios from 'axios';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, ArcElement, Title, Tooltip, Legend, Filler);

const API = 'http://localhost:3000';
const AUTH = { headers: { Authorization: 'Bearer platform-admin-token' } };

const App = () => {
  const [tab, setTab] = useState('overview');
  const [tenants, setTenants] = useState<any[]>([]);
  const [stats, setStats] = useState<any>({ totalTenants: 0, activeTenants: 0, totalKeys: 0, totalRequests: 0, revenueTL: 0, planDistribution: { free: 0, pro: 0, enterprise: 0 } });
  const [metrics, setMetrics] = useState<any>({ dailyTotals: [], daily: [], monthly: [] });
  const [invoices, setInvoices] = useState<any[]>([]);
  const [security, setSecurity] = useState<any>({ totalKeys: 0, activeKeys: 0, revokedKeys: 0, rotatedKeys: 0, blacklistCount: 0, recentKeys: [] });
  const [noisy, setNoisy] = useState<any[]>([]);
  const [quotas, setQuotas] = useState<any[]>([]);
  const [liveMetrics, setLiveMetrics] = useState<any[]>([]);
  const [lastTotal, setLastTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  // Tenant creation form
  const [showForm, setShowForm] = useState(false);
  const [newTenant, setNewTenant] = useState({ name: '', slug: '', plan: 'free' });
  const [createdKey, setCreatedKey] = useState('');
  const [createdKeyTenant, setCreatedKeyTenant] = useState('');
  const [copyFeedback, setCopyFeedback] = useState('');
  // API Test state
  const [testKey, setTestKey] = useState('');
  const [testMethod, setTestMethod] = useState<'GET' | 'POST'>('GET');
  const [testBody, setTestBody] = useState('{"name": "Yeni Kişi", "email": "test@example.com"}');
  const [testResults, setTestResults] = useState<any[]>([]);
  const [testCount, setTestCount] = useState(0);
  const [testSuccess, setTestSuccess] = useState(0);
  const [testBlocked, setTestBlocked] = useState(0);
  const [testing, setTesting] = useState(false);
  const [expandedTenant, setExpandedTenant] = useState<string | null>(null);
  const [tenantContacts, setTenantContacts] = useState<any[]>([]);

  useEffect(() => {
    console.log('🚀 Yerçekimsiz SaaS Dashboard v1.2 Loaded - Billing Engine Ready');
  }, []);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const ts = Date.now();
      const [t, s, m, i, sec, n, q] = await Promise.all([
        axios.get(`${API}/admin/tenants?_=${ts}`, AUTH),
        axios.get(`${API}/admin/stats?_=${ts}`, AUTH),
        axios.get(`${API}/admin/metrics/global?_=${ts}`, AUTH).catch(() => ({ data: { dailyTotals: [], daily: [], monthly: [] } })),
        axios.get(`${API}/admin/invoices?_=${ts}`, AUTH).catch(() => ({ data: [] })),
        axios.get(`${API}/admin/security/overview?_=${ts}`, AUTH).catch(() => ({ data: { totalKeys: 0, activeKeys: 0, revokedKeys: 0, rotatedKeys: 0, blacklistCount: 0, recentKeys: [] } })),
        axios.get(`${API}/admin/noisy-tenants?_=${ts}`, AUTH).catch(() => ({ data: [] })),
        axios.get(`${API}/admin/quotas?_=${ts}`, AUTH).catch(() => ({ data: [] }))
      ]);
      setTenants(t.data); setStats(s.data); setMetrics(m.data); setInvoices(i.data); setSecurity(sec.data); setNoisy(n.data); setQuotas(q.data);
    } catch (e) { console.error(e); }
    setLoading(false);
  }, []);

  const fetchLive = useCallback(async () => {
    try {
      const ts = Date.now();
      const res = await axios.get(`${API}/admin/metrics/realtime?_=${ts}`, AUTH);
      const { totalCalls, timestamp } = res.data;
      const timeStr = new Date(timestamp).toTimeString().split(' ')[0].substring(3, 8); // MM:SS
      
      const delta = lastTotal === null ? 0 : Math.max(0, totalCalls - lastTotal);
      setLastTotal(totalCalls);

      setLiveMetrics(prev => {
        const newData = [...prev, { time: timeStr, count: delta }];
        if (newData.length > 30) return newData.slice(1); 
        return newData;
      });
    } catch (e) { console.warn('Live fetch failed'); }
  }, [lastTotal]);

  useEffect(() => { 
    fetchAll(); 
    const iv = setInterval(fetchAll, 10000); 
    const liveIv = setInterval(fetchLive, 2000); // Check every 2 seconds for super live feel
    return () => { clearInterval(iv); clearInterval(liveIv); }; 
  }, [fetchAll, fetchLive]);

  const suspendTenant = async (id: string) => { await axios.post(`${API}/admin/tenants/${id}/suspend`, {}, AUTH); fetchAll(); };
  const reactivateTenant = async (id: string) => { await axios.post(`${API}/admin/tenants/${id}/reactivate`, {}, AUTH); fetchAll(); };
  const runBilling = async () => {
    setLoading(true);
    try {
      const res = await axios.post(`${API}/admin/billing/run`, {}, AUTH);
      alert(`Fatura başarıyla oluşturuldu: ${res.data.count} fatura.`);
      await fetchAll();
    } catch (e: any) {
      console.error(e);
      alert('Fatura oluşturulurken hata oluştu: ' + (e.response?.data?.error || e.message));
    }
    setLoading(false);
  };

  const revokeKey = async (id: string) => { 
    await axios.post(`${API}/admin/keys/${id}/revoke`, {}, AUTH); 
    fetchAll(); 
  };
  const activateKey = async (id: string) => { 
    await axios.post(`${API}/admin/keys/${id}/activate`, {}, AUTH); 
    fetchAll(); 
  };

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyFeedback(text);
      setTimeout(() => setCopyFeedback(''), 2500);
    } catch {
      // Fallback for older browsers
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy');
      document.body.removeChild(ta);
      setCopyFeedback(text);
      setTimeout(() => setCopyFeedback(''), 2500);
    }
  };

  const createTenant = async () => {
    try {
      const res = await axios.post(`${API}/admin/tenants`, newTenant, AUTH);
      const tid = res.data.tenant_id;
      const keyRes = await axios.post(`${API}/admin/tenants/${tid}/keys`, { name: 'Varsayılan', scopes: ['read','write'] }, AUTH);
      setCreatedKey(keyRes.data.plaintext_key);
      setCreatedKeyTenant(newTenant.name || tid);
      setNewTenant({ name: '', slug: '', plan: 'free' });
      fetchAll();
    } catch (e: any) { alert(e.response?.data?.error || 'Hata!'); }
  };

  const generateKey = async (tid: string) => {
    try {
      const res = await axios.post(`${API}/admin/tenants/${tid}/keys`, { name: 'Yeni Key', scopes: ['read','write'] }, AUTH);
      const key = res.data.plaintext_key;
      setCreatedKey(key);
      setCreatedKeyTenant(tid);
      await copyToClipboard(key);
      fetchAll();
    } catch (e: any) { alert(e.response?.data?.error || 'Hata!'); }
  };

  const runApiTest = async (count: number) => {
    if (!testKey) { alert('Lütfen API Key girin!'); return; }
    setTesting(true); setTestResults([]); setTestCount(0); setTestSuccess(0); setTestBlocked(0);
    const results: any[] = [];
    for (let i = 0; i < count; i++) {
      const start = Date.now();
      try {
        let r;
        if (testMethod === 'GET') {
          r = await axios.get(`${API}/api/v1/contacts`, { headers: { 'X-API-Key': testKey } });
        } else {
          try {
            r = await axios.post(`${API}/api/v1/contacts`, JSON.parse(testBody), { headers: { 'X-API-Key': testKey } });
          } catch (pe) {
            throw new Error('Geçersiz JSON formatı');
          }
        }
        const ms = Date.now() - start;
        const remaining = r.headers['x-ratelimit-remaining'] || '?';
        results.push({ i: i+1, status: r.status, ms, remaining, ok: true, data: r.data });
        setTestSuccess(p => p + 1);
      } catch (e: any) {
        const ms = Date.now() - start;
        const status = e.response?.status || 0;
        results.push({ i: i+1, status, ms, remaining: 0, ok: false, error: e.response?.data?.error || e.message });
        if (status === 429) setTestBlocked(p => p + 1);
      }
      setTestCount(i + 1);
      setTestResults([...results]);
      if (count > 1) await new Promise(res => setTimeout(res, 50));
    }
    setTesting(false);
  };

  const fetchContacts = async (tid: string) => {
    if (expandedTenant === tid) { setExpandedTenant(null); return; }
    try {
      const res = await axios.get(`${API}/admin/tenants/${tid}/contacts`, AUTH);
      setTenantContacts(res.data);
      setExpandedTenant(tid);
    } catch (e) { alert('Rehber çekilemedi'); }
  };

  const handlePay = async (id: string) => {
    window.alert("💰 İşlem Başlatıldı: " + id);
    try {
      const res = await axios.post(`${API}/admin/invoices/${id}/pay?_=${Date.now()}`, {}, AUTH);
      window.alert("✅ Başarılı: " + (res.data.message || "Fatura ödendi"));
      await fetchAll();
    } catch (e: any) {
      const msg = e.response?.data?.error || e.message;
      window.alert("❌ Hata: " + msg);
      console.error(e);
    }
  };

  const cardStyle = { background: 'var(--bg-card)', backdropFilter: 'var(--glass)', border: '1px solid var(--border)', padding: '1.5rem', borderRadius: '16px' };
  const btnStyle = { background: 'var(--primary)', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 };

  // Tenant ID → Name lookup helper
  const tenantMap: Record<string, any> = {};
  for (const t of tenants) { tenantMap[t.tenant_id] = t; }
  const getTenantName = (tid: string) => tenantMap[tid]?.name || tid;
  const getTenantPlan = (tid: string) => tenantMap[tid]?.plan || 'free';

  // Always show the last 7 days to make the chart look like a real monitoring tool
  const fillDailyGaps = (totals: any[]) => {
    const filled: any[] = [];
    const now = new Date();
    
    // Create a map of existing data
    const dataMap: Record<string, any> = {};
    if (totals) {
      totals.forEach(d => dataMap[d.day] = d);
    }

    // Generate last 7 days
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(now.getDate() - i);
      const dayStr = d.toISOString().split('T')[0];
      filled.push(dataMap[dayStr] || { day: dayStr, api_calls: 0, error_count: 0 });
    }
    return filled;
  };

  const filledDailyTotals = fillDailyGaps(metrics.dailyTotals);

  const trafficChart = {
    labels: filledDailyTotals.map((d: any) => {
      const parts = d.day.split('-');
      return `${parts[2]}/${parts[1]}`; // Show as DD/MM
    }),
    datasets: [{
      label: 'API İstekleri',
      data: filledDailyTotals.map((d: any) => d.api_calls),
      fill: true, 
      borderColor: '#6366f1', 
      backgroundColor: 'rgba(99,102,241,0.1)', 
      borderWidth: 3,
      tension: 0.4, 
      pointRadius: 4, 
      pointHoverRadius: 6,
      pointBackgroundColor: '#6366f1',
      pointBorderColor: '#fff',
      pointBorderWidth: 2
    }, {
      label: 'Hatalar',
      data: filledDailyTotals.map((d: any) => d.error_count),
      fill: false, 
      borderColor: '#ef4444', 
      borderWidth: 3,
      tension: 0.4, 
      pointRadius: 4, 
      pointBackgroundColor: '#ef4444',
      pointBorderColor: '#fff',
      pointBorderWidth: 2
    }]
  };

  const planChart = {
    labels: ['Free', 'Pro', 'Enterprise'],
    datasets: [{ 
      data: [stats.planDistribution?.free || 0, stats.planDistribution?.pro || 0, stats.planDistribution?.enterprise || 0], 
      backgroundColor: ['#94a3b8', '#6366f1', '#f59e0b'], 
      hoverOffset: 15,
      borderWidth: 0 
    }]
  };

  const perTenantBar = {
    labels: (metrics.monthly || []).map((m: any) => getTenantName(m.tenant_id)),
    datasets: [{ 
      label: 'Aylık Toplam Kullanım', 
      data: (metrics.monthly || []).map((m: any) => m.api_calls), 
      backgroundColor: 'rgba(99,102,241,0.8)', 
      hoverBackgroundColor: '#6366f1',
      borderRadius: 10,
      barThickness: 30
    }]
  };

  const navItems = [
    { id: 'overview', icon: <LayoutDashboard size={18}/>, label: 'Genel Bakış' },
    { id: 'tenants', icon: <Users size={18}/>, label: 'Kiracılar' },
    { id: 'apitest', icon: <Zap size={18}/>, label: 'API Test' },
    { id: 'metrics', icon: <Activity size={18}/>, label: 'Metrikler' },
    { id: 'billing', icon: <CreditCard size={18}/>, label: 'Faturalama' },
    { id: 'security', icon: <ShieldCheck size={18}/>, label: 'Güvenlik' },
    { id: 'settings', icon: <Settings size={18}/>, label: 'Ayarlar' },
  ];

  const liveChartData = {
    labels: liveMetrics.map(m => m.time),
    datasets: [{
      label: 'Anlık İstek (Son 5 Dakika)',
      data: liveMetrics.map(m => m.count),
      borderColor: '#10b981',
      backgroundColor: 'rgba(16,185,129,0.1)',
      fill: true,
      tension: 0.4,
      pointRadius: 0,
      borderWidth: 2
    }]
  };

  const inputStyle = { background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border)', borderRadius: '8px', padding: '10px 14px', color: '#fff', fontSize: '0.9rem', width: '100%' } as const;

  return (
    <div className="app-container">
      <aside className="sidebar">
        <div className="logo">Yerçekimsiz SaaS</div>
        <nav>
          {navItems.map(n => (
            <div key={n.id} className={`nav-item ${tab === n.id ? 'active' : ''}`} onClick={() => setTab(n.id)}>
              {n.icon} {n.label}
            </div>
          ))}
        </nav>
        <div style={{ marginTop: 'auto', padding: '1rem 0', borderTop: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: '0.75rem' }}>
          Sistem v1.0 — {loading ? '🔄 Yükleniyor...' : '✅ Bağlı'}
          <div style={{marginTop: '4px', opacity: 0.6}}>v1.2.0 - Premium Billing Active</div>
        </div>
      </aside>

      <main className="main-content">

        {/* ===== GENEL BAKIŞ ===== */}
        {tab === 'overview' && (<>
          <header className="header">
            <div>
              <div style={{display:'flex',alignItems:'center',gap:'8px'}}>
                <h1>Platforma Genel Bakış</h1>
                <div className="pulse-live">● LIVE</div>
              </div>
              <p style={{color:'var(--text-muted)'}}>MongoDB + Redis + ScyllaDB canlı veriler.</p>
            </div>
            <button style={btnStyle} onClick={fetchAll} disabled={loading}><RefreshCw size={14} className={loading ? 'spin' : ''} style={{marginRight:6}}/>Yenile</button>
          </header>

          {/* ===== CANLI TRAFİK (YENİ) ===== */}
          <div style={{...cardStyle, marginBottom:'1.5rem', border:'1px solid rgba(16,185,129,0.3)', background:'rgba(16,185,129,0.02)'}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'1rem'}}>
              <h3 style={{color:'#10b981', display:'flex', alignItems:'center', gap:'8px'}}><Zap size={18}/> Gerçek Zamanlı Trafik Akışı</h3>
              <span style={{fontSize:'0.7rem', color:'var(--text-muted)'}}>Her 3 saniyede bir ScyllaDB'den çekilir</span>
            </div>
            <div style={{height:'180px'}}>
              <Line data={liveChartData} options={{
                maintainAspectRatio: false,
                animation: { duration: 1000 },
                plugins: { legend: { display: false } },
                scales: { 
                  y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#94a3b8', stepSize: 1 } },
                  x: { grid: { display: false }, ticks: { color: '#94a3b8', maxRotation: 0, autoSkip: true, maxTicksLimit: 10 } }
                }
              }} />
            </div>
          </div>

          <section className="stats-grid">
            {[
              { label: 'Toplam Kiracı', value: stats.totalTenants },
              { label: 'Aktif API Key', value: stats.totalKeys },
              { label: 'Toplam İstek', value: (stats.totalRequests || 0).toLocaleString() },
              { label: 'Hatalı İstek', value: (stats.totalErrors || 0).toLocaleString(), color: 'var(--error)' },
              { label: 'Tahmini Gelir', value: `${(stats.revenueTL || 0).toLocaleString()} ₺` },
            ].map((s, i) => (
              <div key={i} className="stat-card fade-in" style={{animationDelay:`${i*0.1}s`}}>
                <div className="stat-label">{s.label}</div><div className="stat-value" style={{color: s.color || 'inherit'}}>{s.value}</div>
              </div>
            ))}
          </section>
          <div style={{display:'grid', gridTemplateColumns:'2fr 1fr', gap:'1.5rem', marginBottom:'2rem'}}>
            <div style={{...cardStyle}}><h3 style={{marginBottom:'1rem'}}>Küresel Trafik</h3><div style={{height:'280px'}}><Line data={trafficChart} options={{maintainAspectRatio:false, plugins:{legend:{labels:{color:'#94a3b8'}}}, scales:{y:{grid:{color:'rgba(255,255,255,0.05)'},suggestedMax:10,ticks:{color:'#94a3b8'}},x:{ticks:{color:'#94a3b8'}}}}}/></div></div>
            <div style={{...cardStyle}}><h3 style={{marginBottom:'1rem'}}>Plan Dağılımı</h3><div style={{height:'280px',display:'flex',alignItems:'center',justifyContent:'center'}}><Doughnut data={planChart} options={{maintainAspectRatio:false,plugins:{legend:{labels:{color:'#94a3b8'}}}}}/></div></div>
          </div>
          {noisy.length > 0 && (
            <div style={{...cardStyle, borderColor:'var(--error)', marginBottom:'2rem'}}>
              <h3 style={{color:'var(--error)', marginBottom:'1rem'}}><AlertTriangle size={18} style={{marginRight:8}}/>Noisy Neighbor Uyarısı</h3>
              {noisy.map((n: any) => (
                <div key={n.tenant_id} style={{display:'flex', justifyContent:'space-between', padding:'8px 0', borderBottom:'1px solid var(--border)'}}>
                  <span>{n.tenant_id}</span><span style={{color:'var(--error)'}}>{(n.share * 100).toFixed(1)}% kullanım</span><span className="badge badge-enterprise">{n.recommendation}</span>
                </div>
              ))}
            </div>
          )}

          {/* ===== KOTA KULLANIM GÖSTERGESİ ===== */}
          {quotas.length > 0 && (
            <div style={{...cardStyle, marginBottom:'2rem'}}>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'1.5rem'}}>
                <h3>📊 Canlı API Kota Kullanımı</h3>
                <span style={{fontSize:'0.75rem',color:'var(--text-muted)'}}>Her 8 saniyede güncellenir</span>
              </div>
              <div style={{display:'grid',gap:'16px'}}>
                {quotas.map((q: any) => {
                  const dailyPercent = q.daily_limit > 0 ? Math.min(100, (q.daily_calls / q.daily_limit) * 100) : 0;
                  const barColor = dailyPercent >= 90 ? '#ef4444' : dailyPercent >= 70 ? '#f59e0b' : dailyPercent >= 40 ? '#818cf8' : '#10b981';
                  const planColors: any = { free: '#64748b', pro: '#818cf8', enterprise: '#f59e0b' };
                  return (
                    <div key={q.tenant_id} style={{background:'rgba(255,255,255,0.03)',borderRadius:'12px',padding:'16px',border:'1px solid var(--border)'}}>
                      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'10px'}}>
                        <div style={{display:'flex',alignItems:'center',gap:'10px'}}>
                          <span style={{fontWeight:700,fontSize:'0.95rem'}}>{q.name}</span>
                          <span className="badge" style={{background:`${planColors[q.plan] || '#818cf8'}22`,color:planColors[q.plan] || '#818cf8'}}>{q.plan.toUpperCase()}</span>
                        </div>
                        <div style={{display:'flex',alignItems:'center',gap:'16px',fontSize:'0.8rem'}}>
                          <span style={{color:'var(--text-muted)'}}>Günlük: <strong style={{color:'#fff'}}>{q.daily_calls.toLocaleString()}</strong> / {q.daily_limit.toLocaleString()}</span>
                          <span style={{color:'var(--text-muted)'}}>Aylık: <strong style={{color:'#fff'}}>{q.monthly_calls.toLocaleString()}</strong></span>
                          <span style={{color: q.rate_remaining < 10 ? 'var(--error)' : 'var(--text-muted)'}}>⚡ {q.rate_remaining}/{q.rate_per_minute}/dk</span>
                        </div>
                      </div>
                      <div style={{position:'relative',height:'28px',background:'rgba(255,255,255,0.06)',borderRadius:'14px',overflow:'hidden'}}>
                        <div style={{
                          width: `${dailyPercent}%`,
                          height: '100%',
                          background: `linear-gradient(90deg, ${barColor}cc, ${barColor})`,
                          borderRadius: '14px',
                          transition: 'width 0.8s ease',
                          boxShadow: `0 0 12px ${barColor}44`,
                          display: 'flex', alignItems: 'center', justifyContent: 'flex-end', paddingRight: '10px',
                          minWidth: dailyPercent > 0 ? '48px' : '0'
                        }}>
                          {dailyPercent > 5 && <span style={{fontSize:'0.7rem',fontWeight:700,color:'#fff',textShadow:'0 1px 2px rgba(0,0,0,0.3)'}}>{dailyPercent.toFixed(1)}%</span>}
                        </div>
                        {dailyPercent <= 5 && dailyPercent > 0 && <span style={{position:'absolute',left:'8px',top:'50%',transform:'translateY(-50%)',fontSize:'0.7rem',fontWeight:600,color:'var(--text-muted)'}}>{dailyPercent.toFixed(1)}%</span>}
                      </div>
                      {dailyPercent >= 90 && <div style={{marginTop:'6px',fontSize:'0.7rem',color:'var(--error)',fontWeight:600}}>⚠️ Günlük kota neredeyse doldu! Plan yükseltmesi önerilir.</div>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>)}

        {/* ===== KİRACILAR ===== */}
        {tab === 'tenants' && (<>
          <header className="header">
            <div><h1>Kiracı Yönetimi</h1><p style={{color:'var(--text-muted)'}}>Tenant oluştur, API key üret, plan değiştir.</p></div>
            <div style={{display:'flex',gap:'0.5rem'}}>
              <button style={btnStyle} onClick={() => setShowForm(!showForm)}><Plus size={14} style={{marginRight:4}}/>Yeni Kiracı</button>
              <button style={{...btnStyle,background:'transparent',border:'1px solid var(--border)'}} onClick={fetchAll}><RefreshCw size={14} style={{marginRight:4}}/>Yenile</button>
            </div>
          </header>

          {/* Yeni Kiracı Formu */}
          {showForm && (
            <div style={{...cardStyle, marginBottom:'1.5rem', border:'1px solid var(--primary)'}}>
              <h3 style={{marginBottom:'1rem'}}>➕ Yeni Kiracı Oluştur</h3>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr auto',gap:'1rem',alignItems:'end'}}>
                <div><label style={{fontSize:'0.75rem',color:'var(--text-muted)',display:'block',marginBottom:4}}>Şirket Adı</label><input style={inputStyle} value={newTenant.name} onChange={e=>setNewTenant({...newTenant,name:e.target.value})} placeholder="ACME Yazılım A.Ş."/></div>
                <div><label style={{fontSize:'0.75rem',color:'var(--text-muted)',display:'block',marginBottom:4}}>Slug</label><input style={inputStyle} value={newTenant.slug} onChange={e=>setNewTenant({...newTenant,slug:e.target.value})} placeholder="acme-yazilim"/></div>
                <div><label style={{fontSize:'0.75rem',color:'var(--text-muted)',display:'block',marginBottom:4}}>Plan</label><select style={{...inputStyle,cursor:'pointer'}} value={newTenant.plan} onChange={e=>setNewTenant({...newTenant,plan:e.target.value})}><option value="free">Free</option><option value="pro">Pro</option><option value="enterprise">Enterprise</option></select></div>
                <button style={{...btnStyle,padding:'10px 24px'}} onClick={createTenant}>Oluştur</button>
              </div>
              {createdKey && (
                <div style={{marginTop:'1rem',padding:'16px',background:'rgba(16,185,129,0.08)',border:'1px solid var(--success)',borderRadius:'12px'}}>
                  <div style={{fontSize:'0.8rem',color:'var(--success)',marginBottom:8,fontWeight:600}}>✅ {createdKeyTenant ? `"${createdKeyTenant}" için` : ''} API Key oluşturuldu! Bu key sadece bir kez gösterilir:</div>
                  <div style={{display:'flex',alignItems:'center',gap:'8px',background:'rgba(0,0,0,0.3)',borderRadius:'8px',padding:'10px 14px'}}>
                    <code style={{fontSize:'0.85rem',wordBreak:'break-all',color:'#fff',flex:1,userSelect:'all'}}>{createdKey}</code>
                    <button
                      onClick={() => copyToClipboard(createdKey)}
                      style={{...btnStyle, background: copyFeedback === createdKey ? 'var(--success)' : '#818cf8', padding:'6px 14px',fontSize:'0.75rem',display:'flex',alignItems:'center',gap:'4px',flexShrink:0,transition:'all 0.3s ease',minWidth:'90px',justifyContent:'center'}}
                    >
                      {copyFeedback === createdKey ? <><Check size={13}/> Kopyalandı</> : <><Copy size={13}/> Kopyala</>}
                    </button>
                  </div>
                  <div style={{fontSize:'0.7rem',color:'var(--text-muted)',marginTop:8}}>💡 Key'e tıklayarak seçebilir veya "Kopyala" butonunu kullanabilirsiniz.</div>
                </div>
              )}
            </div>
          )}

          <section className="stats-grid" style={{marginBottom:'2rem'}}>
            {[{label:'Toplam',value:stats.totalTenants},{label:'Aktif',value:stats.activeTenants},{label:'Free',value:stats.planDistribution?.free||0},{label:'Pro',value:stats.planDistribution?.pro||0}].map((s,i)=>(
              <div key={i} className="stat-card fade-in"><div className="stat-label">{s.label}</div><div className="stat-value">{s.value}</div></div>
            ))}
          </section>
          <table className="data-table">
            <thead><tr><th>Kiracı Adı</th><th>ID / Slug</th><th>Plan</th><th>Durum</th><th>API Key</th><th>İzolasyon</th><th>Rate Limit</th><th>İşlemler</th></tr></thead>
            <tbody>
              {tenants.map((t, i) => (
                <>
                  <tr key={t._id} className="fade-in" style={{animationDelay:`${i*0.05}s`}}>
                    <td style={{fontWeight:600}}>{t.name}</td>
                    <td><div style={{fontSize:'0.85rem'}}>{t.tenant_id}</div><div style={{fontSize:'0.7rem',color:'var(--text-muted)'}}>{t.slug}</div></td>
                    <td><span className={`badge badge-${t.plan}`}>{t.plan.toUpperCase()}</span></td>
                    <td><span className="badge" style={{background: t.status==='active'?'rgba(16,185,129,0.15)':'rgba(239,68,68,0.15)', color: t.status==='active'?'var(--success)':'var(--error)'}}>{t.status === 'active' ? 'Aktif' : 'Durduruldu'}</span></td>
                    <td>
                      <div style={{fontSize:'0.85rem', fontWeight:600}}>{t.key_stats?.active || 0} Aktif</div>
                      <div style={{fontSize:'0.7rem', color:'var(--text-muted)'}}>{t.key_stats?.total || 0} Toplam</div>
                    </td>
                    <td style={{fontSize:'0.8rem'}}>{t.isolation_mode === 'dedicated_db' ? '🔒 Ayrı DB' : '📂 Paylaşımlı'}</td>
                    <td style={{fontSize:'0.8rem'}}>{t.limits?.rate_per_minute || 60}/dk</td>
                    <td style={{display:'flex',gap:'4px',flexWrap:'wrap'}}>
                      <button onClick={() => fetchContacts(t.tenant_id)} style={{...btnStyle, background:'rgba(255,255,255,0.05)', border:'1px solid var(--border)', padding:'4px 8px', fontSize:'0.7rem'}}><Users size={12}/> Rehber</button>
                      <button onClick={() => generateKey(t.tenant_id)} style={{...btnStyle, background:'#818cf8', padding:'4px 8px', fontSize:'0.7rem'}}><Key size={12}/> Key</button>
                      {t.status === 'active'
                        ? <button onClick={() => suspendTenant(t.tenant_id)} style={{...btnStyle, background:'var(--error)', padding:'4px 8px', fontSize:'0.7rem'}}>Durdur</button>
                        : <button onClick={() => reactivateTenant(t.tenant_id)} style={{...btnStyle, background:'var(--success)', padding:'4px 8px', fontSize:'0.7rem'}}>Aktifle</button>
                      }
                    </td>
                  </tr>
                  {expandedTenant === t.tenant_id && (
                    <tr>
                      <td colSpan={8} style={{padding:'0 1rem 1rem'}}>
                        <div style={{...cardStyle, padding:'1rem', background:'rgba(0,0,0,0.2)'}}>
                          <h4 style={{marginBottom:'0.5rem', fontSize:'0.9rem'}}>📇 "{t.name}" Kişi Rehberi (Veritabanı)</h4>
                          {tenantContacts.length > 0 ? (
                            <table style={{width:'100%', fontSize:'0.8rem'}}>
                              <thead><tr style={{textAlign:'left', color:'var(--text-muted)'}}><th>Ad</th><th>E-posta</th><th>ID</th></tr></thead>
                              <tbody>
                                {tenantContacts.map((c, ci) => (
                                  <tr key={ci}><td style={{padding:'4px 0'}}>{c.name}</td><td>{c.email}</td><td style={{opacity:0.6}}>{c.contact_id}</td></tr>
                                ))}
                              </tbody>
                            </table>
                          ) : <div style={{textAlign:'center', color:'var(--text-muted)', fontSize:'0.8rem', padding:'1rem'}}>Rehber boş. API Test aracından POST isteği atarak veri ekleyebilirsiniz.</div>}
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
        </>)}

        {/* ===== API TEST ===== */}
        {tab === 'apitest' && (<>
          <header className="header">
            <div><h1>🧪 API Test Aracı</h1><p style={{color:'var(--text-muted)'}}>Rate limit, izolasyon ve tenant API'lerini canlı test et.</p></div>
          </header>

          <div style={{...cardStyle, marginBottom:'1.5rem'}}>
            <h3 style={{marginBottom:'1rem'}}>API Key ile Test</h3>
            <div style={{display:'grid', gridTemplateColumns:'1fr auto 2fr', gap:'1rem', alignItems:'end', marginBottom:'1rem'}}>
              <div><label style={{fontSize:'0.75rem',color:'var(--text-muted)',display:'block',marginBottom:4}}>API Key</label><input style={inputStyle} value={testKey} onChange={e=>setTestKey(e.target.value)} placeholder="sk_test_ten-free_12345"/></div>
              <div>
                <label style={{fontSize:'0.75rem',color:'var(--text-muted)',display:'block',marginBottom:4}}>Metod</label>
                <div style={{display:'flex', background:'rgba(255,255,255,0.05)', borderRadius:'8px', padding:'4px'}}>
                  <button onClick={()=>setTestMethod('GET')} style={{...btnStyle, background:testMethod==='GET'?'var(--primary)':'transparent', padding:'6px 12px'}}>GET</button>
                  <button onClick={()=>setTestMethod('POST')} style={{...btnStyle, background:testMethod==='POST'?'var(--primary)':'transparent', padding:'6px 12px'}}>POST</button>
                </div>
              </div>
              {testMethod === 'POST' && (
                <div><label style={{fontSize:'0.75rem',color:'var(--text-muted)',display:'block',marginBottom:4}}>Request Body (JSON)</label><input style={inputStyle} value={testBody} onChange={e=>setTestBody(e.target.value)}/></div>
              )}
            </div>
            <div style={{display:'flex',gap:'0.5rem',flexWrap:'wrap'}}>
              <button style={{...btnStyle, background:testMethod==='POST'?'var(--success)':'var(--primary)'}} onClick={()=>runApiTest(1)} disabled={testing}><Send size={14} style={{marginRight:4}}/>{testMethod==='POST'?'Veri Kaydet':'1 İstek (Oku)'}</button>
              <button style={btnStyle} onClick={()=>runApiTest(10)} disabled={testing}>10 İstek</button>
              <button style={btnStyle} onClick={()=>runApiTest(30)} disabled={testing}>30 İstek</button>
              <button style={{...btnStyle,background:'var(--warning)'}} onClick={()=>runApiTest(65)} disabled={testing}>65 İstek (Rate Limit Test)</button>
            </div>
            <div style={{fontSize:'0.75rem',color:'var(--text-muted)',marginTop:'0.5rem'}}>💡 {testMethod === 'GET' ? 'GET /contacts — Veritabanından verileri okur.' : 'POST /contacts — Veritabanına yeni veri ekler.'}</div>
          </div>

          {/* Sayaçlar */}
          <section className="stats-grid" style={{marginBottom:'1.5rem'}}>
            <div className="stat-card"><div className="stat-label">Gönderilen</div><div className="stat-value" style={{color:'#818cf8'}}>{testCount}</div></div>
            <div className="stat-card"><div className="stat-label">Başarılı (200)</div><div className="stat-value" style={{color:'var(--success)'}}>{testSuccess}</div></div>
            <div className="stat-card"><div className="stat-label">Engellenen (429)</div><div className="stat-value" style={{color:'var(--error)'}}>{testBlocked}</div></div>
            <div className="stat-card"><div className="stat-label">Başarı Oranı</div><div className="stat-value">{testCount > 0 ? ((testSuccess/testCount)*100).toFixed(1)+'%' : '-'}</div></div>
          </section>

          {testing && <div style={{textAlign:'center',padding:'1rem',color:'var(--primary)',fontSize:'1.2rem'}}>⏳ Test devam ediyor... {testCount} istek gönderildi</div>}

          {/* Sonuçlar */}
          {testResults.length > 0 && (
            <div style={{...cardStyle, maxHeight:'400px', overflowY:'auto'}}>
              <h3 style={{marginBottom:'1rem'}}>Sonuçlar</h3>
              <table className="data-table">
                <thead><tr><th>#</th><th>Durum</th><th>Süre</th><th>Kalan Limit</th><th>Dönen Veri / Hata</th></tr></thead>
                <tbody>
                  {testResults.map((r,i) => (
                    <tr key={i}>
                      <td>{r.i}</td>
                      <td><span className="badge" style={{background: r.ok?'rgba(16,185,129,0.15)':'rgba(239,68,68,0.15)', color: r.ok?'var(--success)':'var(--error)'}}>{r.status}</span></td>
                      <td>{r.ms}ms</td>
                      <td>{r.remaining}</td>
                      <td>
                        <div style={{fontSize:'0.75rem', maxWidth:'400px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', fontFamily:'monospace'}}>
                          {r.ok ? JSON.stringify(r.data) : <span style={{color:'var(--error)'}}>{r.error}</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div style={{...cardStyle, marginTop:'1.5rem'}}>
            <h3 style={{marginBottom:'0.5rem'}}>📌 Mevcut Test Anahtarları</h3>
            <div style={{display:'grid',gap:'8px',marginTop:'0.5rem'}}>
              {[{k:'sk_test_ten-free_12345',p:'Free (60/dk)'},{k:'sk_test_ten-pro_12345',p:'Pro (1000/dk)'},{k:'sk_test_ten-ent_12345',p:'Enterprise (10000/dk)'}].map((item,i)=>(
                <div key={i} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'8px 12px',background:'rgba(255,255,255,0.03)',borderRadius:'8px'}}>
                  <div><code style={{fontSize:'0.85rem'}}>{item.k}</code><span style={{marginLeft:8,fontSize:'0.75rem',color:'var(--text-muted)'}}>{item.p}</span></div>
                  <button style={{...btnStyle,padding:'4px 12px',fontSize:'0.75rem'}} onClick={()=>setTestKey(item.k)}>Kullan</button>
                </div>
              ))}
            </div>
          </div>
        </>)}

        {/* ===== METRİKLER ===== */}
        {tab === 'metrics' && (<>
          <header className="header">
            <div><h1>Kullanım Metrikleri</h1><p style={{color:'var(--text-muted)'}}>ScyllaDB zaman serisi verileri — tenant başına kullanım.</p></div>
            <button style={btnStyle} onClick={fetchAll} disabled={loading}><RefreshCw size={14} className={loading ? 'spin' : ''} style={{marginRight:6}}/>Yenile</button>
          </header>
          <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:'1.5rem', marginBottom:'2rem'}}>
            <div style={cardStyle}><h3 style={{marginBottom:'1rem'}}>Günlük API Çağrıları</h3><div style={{height:'300px'}}><Line data={trafficChart} options={{maintainAspectRatio:false,plugins:{legend:{labels:{color:'#94a3b8'}}},scales:{y:{grid:{color:'rgba(255,255,255,0.05)'},ticks:{color:'#94a3b8'}},x:{ticks:{color:'#94a3b8'}}}}}/></div></div>
            <div style={cardStyle}><h3 style={{marginBottom:'1rem'}}>Tenant Başına Kullanım</h3><div style={{height:'300px'}}><Bar data={perTenantBar} options={{maintainAspectRatio:false,plugins:{legend:{labels:{color:'#94a3b8'}}},scales:{y:{grid:{color:'rgba(255,255,255,0.05)'},ticks:{color:'#94a3b8'}},x:{ticks:{color:'#94a3b8'}}}}}/></div></div>
          </div>
          <h3 style={{marginBottom:'1rem'}}>Aylık Detay Tablosu</h3>
          <table className="data-table">
            <thead><tr><th>Tenant ID</th><th>Dönem</th><th>API Çağrı</th><th>Depolama (MB)</th><th>Bant Genişliği (MB)</th></tr></thead>
            <tbody>
              {metrics.monthly.length > 0 ? metrics.monthly.map((m: any, i: number) => (
                <tr key={i}><td>{m.tenant_id}</td><td>{m.year_month || '-'}</td><td>{(m.api_calls || 0).toLocaleString()}</td><td>{m.storage_mb || 0}</td><td>{m.bandwidth_mb || 0}</td></tr>
              )) : <tr><td colSpan={5} style={{textAlign:'center',color:'var(--text-muted)'}}>Henüz metrik verisi yok. API çağrıları yaptıkça veriler burada görünecek.</td></tr>}
            </tbody>
          </table>
          <h3 style={{margin:'2rem 0 1rem'}}>Günlük Detay</h3>
          <table className="data-table">
            <thead><tr><th>Tenant ID</th><th>Gün</th><th>API Çağrı</th><th>Hata Sayısı</th></tr></thead>
            <tbody>
              {metrics.daily.length > 0 ? metrics.daily.map((d: any, i: number) => (
                <tr key={i}><td>{d.tenant_id}</td><td>{d.day}</td><td>{(d.api_calls || 0).toLocaleString()}</td><td style={{color: d.error_count > 0 ? 'var(--error)' : 'inherit'}}>{d.error_count || 0}</td></tr>
              )) : <tr><td colSpan={4} style={{textAlign:'center',color:'var(--text-muted)'}}>Henüz günlük veri yok.</td></tr>}
            </tbody>
          </table>
        </>)}

        {/* ===== FATURALAMA (YENİLENMİŞ TASARIM) ===== */}
        {tab === 'billing' && (<>
          <header className="header">
            <div>
              <h1 style={{fontSize:'2rem', fontWeight:800, letterSpacing:'-0.02em'}}>Faturalama Sistemi</h1>
              <p style={{color:'var(--text-muted)'}}>Kurumsal fatura takibi ve tahsilat yönetimi.</p>
            </div>
            <div style={{display:'flex',gap:'1rem'}}>
              <button className="btn-success-soft" style={{...btnStyle, padding:'10px 20px'}} onClick={runBilling} disabled={loading}>
                <FileText size={16} style={{marginRight:8}}/> Yeni Dönem Faturalarını Oluştur
              </button>
              <button style={{...btnStyle, background:'rgba(255,255,255,0.05)', border:'1px solid var(--border)'}} onClick={fetchAll}>
                <RefreshCw size={16} className={loading ? 'spin' : ''}/>
              </button>
            </div>
          </header>

          <div style={{display:'grid', gridTemplateColumns:'repeat(4, 1fr)', gap:'1.5rem', marginBottom:'2rem'}}>
            {[
              { label: 'Toplam Fatura', value: invoices.length, icon: <FileText size={20}/>, color: '#818cf8' },
              { label: 'Bekleyen Ödeme', value: invoices.filter((i: any) => i.status === 'pending').length, icon: <Clock size={20}/>, color: '#f59e0b' },
              { label: 'Toplam Tahsilat', value: `${(invoices.filter((i:any)=>i.status==='paid').reduce((a:number,b:any)=>a+(b.total_kurus||0),0)/100).toLocaleString()} ₺`, icon: <Check size={20}/>, color: '#10b981' },
              { label: 'Aylık Ciro (Brüt)', value: `${(invoices.reduce((a:number,b:any)=>a+(b.total_kurus||0),0)/100).toLocaleString()} ₺`, icon: <CreditCard size={20}/>, color: '#fff' },
            ].map((s, i) => (
              <div key={i} className="stat-card fade-in" style={{borderBottom:`3px solid ${s.color}`}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'12px'}}>
                  <span className="stat-label">{s.label}</span>
                  <span style={{color:s.color, opacity:0.8}}>{s.icon}</span>
                </div>
                <div className="stat-value" style={{fontSize:'1.6rem'}}>{s.value}</div>
              </div>
            ))}
          </div>

          <div style={cardStyle}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'1.5rem'}}>
              <h3 style={{fontSize:'1.2rem'}}>Fatura Listesi</h3>
              <div style={{fontSize:'0.8rem', color:'var(--text-muted)'}}>{invoices.length} kayıt listeleniyor</div>
            </div>
            
            <table className="data-table">
              <thead>
                <tr>
                  <th>Fatura Bilgisi</th>
                  <th>Müşteri (Kiracı)</th>
                  <th style={{textAlign:'center'}}>Kullanım Detayı</th>
                  <th>Toplam Tutar</th>
                  <th>Durum</th>
                  <th style={{textAlign:'right'}}>İşlemler</th>
                </tr>
              </thead>
              <tbody>
                {invoices.length > 0 ? invoices.map((inv: any, i: number) => {
                  const plan = getTenantPlan(inv.tenant_id);
                  const planColors: any = { free: '#94a3b8', pro: '#818cf8', enterprise: '#f59e0b' };
                  const periodStr = inv.period ? `${inv.period.year}-${String(inv.period.month).padStart(2,'0')}` : '-';
                  
                  return (
                    <tr key={inv._id || i} className="fade-in" style={{animationDelay:`${i*0.02}s`}}>
                      <td>
                        <div style={{fontWeight:700, color:'#fff', fontSize:'0.9rem'}}>{inv.invoice_id}</div>
                        <div style={{fontSize:'0.75rem', color:'var(--text-muted)'}}>{periodStr} Dönemi</div>
                      </td>
                      <td>
                        <div style={{fontWeight:600}}>{getTenantName(inv.tenant_id)}</div>
                        <span style={{fontSize:'0.7rem', color:planColors[plan]}}>{plan.toUpperCase()} PLAN</span>
                      </td>
                      <td style={{textAlign:'center'}}>
                        <div style={{fontSize:'0.9rem', fontWeight:600}}>{(inv.usage?.api_calls || 0).toLocaleString()}</div>
                        <div style={{fontSize:'0.7rem', color:'var(--text-muted)'}}>API Çağrısı</div>
                      </td>
                      <td>
                        <div style={{fontSize:'1rem', fontWeight:800, color:'#fff'}}>{((inv.total_kurus || 0) / 100).toLocaleString()} ₺</div>
                        <div style={{fontSize:'0.7rem', color:'var(--text-muted)'}}>{((inv.vat_kurus || 0) / 100).toLocaleString()} ₺ KDV dahil</div>
                      </td>
                      <td>
                        <span className={`badge status-${inv.status === 'paid' ? 'paid' : 'pending'}`} style={{padding:'6px 12px', borderRadius:'20px', fontWeight:700, fontSize:'0.7rem'}}>
                          {inv.status === 'paid' ? 'ÖDENDİ' : 'BEKLİYOR'}
                        </span>
                      </td>
                      <td style={{textAlign:'right'}}>
                        {inv.status === 'pending' ? (
                          <button 
                            className="btn-success-soft btn-sm" 
                            onClick={() => {
                              const targetId = inv._id || inv.invoice_id;
                              console.log('Paying invoice:', targetId);
                              handlePay(targetId);
                            }}
                            style={{borderRadius:'8px', fontWeight:700, border:'1px solid var(--success)'}}
                          >
                            Ödendi İşaretle
                          </button>
                        ) : (
                          <div style={{display:'flex', alignItems:'center', justifyContent:'flex-end', gap:'6px', color:'var(--success)', fontWeight:700, fontSize:'0.8rem'}}>
                            <Check size={16}/> Arşivlendi
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                }) : (
                  <tr>
                    <td colSpan={6} style={{textAlign:'center', padding:'4rem', color:'var(--text-muted)'}}>
                      <div style={{marginBottom:'1rem'}}><FileText size={48} opacity={0.2}/></div>
                      Henüz fatura oluşturulmamış. "Yeni Dönem" butonu ile başlatın.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>)}

        {/* ===== GÜVENLİK ===== */}
        {tab === 'security' && (<>
          <header className="header">
            <div><h1>Güvenlik Merkezi</h1><p style={{color:'var(--text-muted)'}}>API key yönetimi, kara liste ve güvenlik durumu.</p></div>
            <button style={btnStyle} onClick={fetchAll} disabled={loading}><RefreshCw size={14} className={loading ? 'spin' : ''} style={{marginRight:6}}/>Yenile</button>
          </header>
          <section className="stats-grid" style={{marginBottom:'2rem'}}>
            {[
              { label: 'Toplam Key', value: security.totalKeys, icon: <Key size={20} color="#818cf8"/> },
              { label: 'Aktif Key', value: security.activeKeys, icon: <ShieldCheck size={20} color="#10b981"/> },
              { label: 'İptal Edilen', value: security.revokedKeys, icon: <AlertTriangle size={20} color="#ef4444"/> },
              { label: 'Kara Liste', value: security.blacklistCount, icon: <ShieldCheck size={20} color="#f59e0b"/> },
            ].map((s, i) => (
              <div key={i} className="stat-card fade-in" style={{animationDelay:`${i*0.1}s`}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><div className="stat-label">{s.label}</div>{s.icon}</div>
                <div className="stat-value">{s.value}</div>
              </div>
            ))}
          </section>
          <table className="data-table">
            <thead><tr><th>Key ID</th><th>Kiracı</th><th>İsim</th><th>Prefix</th><th>Durum</th><th>Oluşturulma</th><th>İşlem</th></tr></thead>
            <tbody>
              {security.recentKeys?.map((k: any, i: number) => (
                <tr key={i} className="fade-in">
                  <td style={{fontFamily:'monospace',fontSize:'0.8rem'}}>{k.key_id}</td>
                  <td>
                    <div style={{fontWeight:600, display:'flex', alignItems:'center', gap:'4px'}}>
                      {getTenantName(k.tenant_id)}
                      {tenantMap[k.tenant_id]?.status === 'suspended' && <span title="Kiracı Askıya Alındı" style={{color:'var(--error)'}}><ShieldAlert size={14}/></span>}
                    </div>
                    <div style={{fontSize:'0.7rem',color:'var(--text-muted)'}}>{k.tenant_id}</div>
                  </td>
                  <td>{k.name}</td>
                  <td style={{fontFamily:'monospace'}}>{k.key_prefix}••••</td>
                  <td><span className="badge" style={{background: k.status==='active'?'rgba(16,185,129,0.15)':'rgba(239,68,68,0.15)', color: k.status==='active'?'var(--success)':'var(--error)'}}>{k.status}</span></td>
                  <td style={{fontSize:'0.8rem'}}>{new Date(k.created_at).toLocaleDateString('tr-TR')}</td>
                  <td>
                    {k.status === 'active' ? (
                      <button style={{...btnStyle, background:'rgba(239,68,68,0.1)', color:'var(--error)', border:'1px solid var(--error)', padding:'4px 8px', fontSize:'0.7rem'}} onClick={()=>revokeKey(k.key_id)}>İptal Et</button>
                    ) : (
                      <button style={{...btnStyle, background:'rgba(16,185,129,0.1)', color:'var(--success)', border:'1px solid var(--success)', padding:'4px 8px', fontSize:'0.7rem'}} onClick={()=>activateKey(k.key_id)}>Aktif Et</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{...cardStyle, marginTop:'2rem'}}>
            <h3 style={{marginBottom:'1rem'}}>🔐 Güvenlik Politikaları</h3>
            <ul style={{color:'var(--text-muted)',lineHeight:2,paddingLeft:'1.5rem'}}>
              <li>API anahtarları <strong>SHA-256</strong> ile hash'lenir — plaintext asla saklanmaz</li>
              <li>Key rotation: Eski anahtar <strong>24 saat</strong> daha geçerli kalır</li>
              <li>İptal edilen anahtarlar Redis <strong>kara listesine</strong> eklenir</li>
              <li>Tüm istekler <strong>tenant_id</strong> ile izole edilir</li>
              <li>KVKK uyumlu: Kişisel veriler hash'lenerek saklanır</li>
            </ul>
          </div>
        </>)}

        {/* ===== AYARLAR ===== */}
        {tab === 'settings' && (<>
          <header className="header">
            <div><h1>Platform Ayarları</h1><p style={{color:'var(--text-muted)'}}>Sistem yapılandırması ve plan limitleri.</p></div>
          </header>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'1.5rem'}}>
            <div style={cardStyle}>
              <h3 style={{marginBottom:'1.5rem'}}>📊 Veritabanı Bağlantıları</h3>
              {[
                { name: 'MongoDB', status: 'Bağlı', desc: 'Tenant verileri, API key, faturalar', color: '#10b981' },
                { name: 'Redis', status: 'Bağlı', desc: 'Rate limit, cache, kara liste', color: '#10b981' },
                { name: 'ScyllaDB', status: 'Bağlı', desc: 'Zaman serisi metrikler', color: '#10b981' },
              ].map((db, i) => (
                <div key={i} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'12px 0',borderBottom:'1px solid var(--border)'}}>
                  <div><div style={{fontWeight:600}}>{db.name}</div><div style={{fontSize:'0.75rem',color:'var(--text-muted)'}}>{db.desc}</div></div>
                  <span className="badge" style={{background:`${db.color}22`,color:db.color}}>{db.status}</span>
                </div>
              ))}
            </div>
            <div style={cardStyle}>
              <h3 style={{marginBottom:'1.5rem'}}>📋 Plan Limitleri</h3>
              <table style={{width:'100%',fontSize:'0.85rem'}}>
                <thead><tr style={{color:'var(--text-muted)'}}><th style={{textAlign:'left',padding:'8px'}}>Özellik</th><th>Free</th><th>Pro</th><th>Enterprise</th></tr></thead>
                <tbody>
                  {[
                    ['Rate Limit', '60/dk', '1.000/dk', '10.000/dk'],
                    ['Günlük Çağrı', '1.000', '50.000', '1.000.000'],
                    ['Depolama', '1 GB', '50 GB', '500 GB'],
                    ['Kullanıcı', '5', '100', '1.000'],
                    ['İzolasyon', 'Paylaşımlı', 'Paylaşımlı', 'Ayrı DB'],
                    ['Aylık Ücret', 'Ücretsiz', '250 ₺', '1.000 ₺'],
                  ].map((row, i) => (
                    <tr key={i} style={{borderBottom:'1px solid var(--border)'}}>{row.map((c, j) => <td key={j} style={{padding:'10px 8px',textAlign:j===0?'left':'center'}}>{c}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div style={{...cardStyle, marginTop:'1.5rem'}}>
            <h3 style={{marginBottom:'1rem'}}>⚙️ Sistem Bilgileri</h3>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:'1rem'}}>
              {[
                { label: 'Platform Versiyonu', value: 'v1.0.0' },
                { label: 'Node.js', value: 'v20 (Alpine)' },
                { label: 'API Portu', value: ':3000' },
                { label: 'CAP — MongoDB', value: 'CP (Consistency)' },
                { label: 'CAP — Redis', value: 'AP (Availability)' },
                { label: 'CAP — ScyllaDB', value: 'AP (Availability)' },
              ].map((info, i) => (
                <div key={i} style={{padding:'12px',background:'rgba(255,255,255,0.03)',borderRadius:'8px'}}>
                  <div style={{fontSize:'0.75rem',color:'var(--text-muted)',marginBottom:'4px'}}>{info.label}</div>
                  <div style={{fontWeight:600,fontSize:'0.9rem'}}>{info.value}</div>
                </div>
              ))}
            </div>
          </div>
        </>)}

      </main>

      {/* Kopyalama Toast Bildirimi */}
      {copyFeedback && (
        <div style={{
          position: 'fixed', bottom: '2rem', right: '2rem',
          background: 'linear-gradient(135deg, #10b981, #059669)',
          color: '#fff', padding: '14px 24px', borderRadius: '12px',
          boxShadow: '0 8px 32px rgba(16,185,129,0.35)',
          display: 'flex', alignItems: 'center', gap: '10px',
          fontSize: '0.9rem', fontWeight: 600, zIndex: 9999,
          animation: 'slideUp 0.4s ease'
        }}>
          <Check size={18}/> API Key panoya kopyalandı!
        </div>
      )}
    </div>
  );
};

export default App;
