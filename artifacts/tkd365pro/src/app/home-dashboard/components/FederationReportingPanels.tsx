import React, { useState, useEffect } from 'react';
import { Award, CalendarCheck, Users2, Bell, CheckCircle, Clock, XCircle, TrendingUp } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

function formatNumber(n: number): string {
  return n.toLocaleString('fr-FR');
}

interface CertificationItem {
  name: string;
  type: string;
  date: string;
  status: 'validated' | 'pending';
}

interface EventItem {
  name: string;
  type: string;
  participants: number;
  completedAt: string;
}

interface StaffItem {
  name: string;
  role: string;
  actions: number;
  lastActive: string;
}

interface AlertItem {
  channel: string;
  sent: number;
  delivered: number;
  failed: number;
}

const eventTypeColor: Record<string, string> = {
  Kyorugi: 'bg-primary-100 text-primary-700',
  Poomsae: 'bg-blue-100 text-blue-700',
  Casse: 'bg-purple-100 text-purple-700',
};

export default function FederationReportingPanels() {
  const [certifications, setCertifications] = useState<CertificationItem[]>([]);
  const [completedEvents, setCompletedEvents] = useState<EventItem[]>([]);
  const [staffActivity, setStaffActivity] = useState<StaffItem[]>([]);
  const [alertMetrics, setAlertMetrics] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      const supabase = createClient();

      // Fetch recent grade passages (certifications)
      const { data: gradeData } = await supabase
        .from('grade_passages')
        .select('id, athlete_name:candidate_name, belt_level:target_belt, passage_date:exam_date, status:exam_result')
        .order('exam_date', { ascending: false })
        .limit(6);

      if (gradeData && gradeData.length > 0) {
        setCertifications(gradeData.map((g: Record<string, unknown>) => ({
          name: String(g.athlete_name ?? ''),
          type: String(g.belt_level ?? ''),
          date: g.passage_date ? new Date(String(g.passage_date)).toLocaleDateString('fr-FR') : '',
          status: (String(g.status ?? '')).toLowerCase().includes('valid') || (String(g.status ?? '')).toLowerCase() === 'passed' ? 'validated' : 'pending',
        })));
      } else {
        setCertifications([]);
      }

      // Fetch completed competitions
      const { data: compData } = await supabase
        .from('competitions')
        .select('id, name, type:comp_type, current_participants:participants_count, end_date:date_end, status')
        .order('date_end', { ascending: false })
        .limit(4);

      if (compData && compData.length > 0) {
        // Show all competitions (completed or otherwise) sorted by end_date
        const completedOrAll = compData.filter((c: Record<string, unknown>) => {
          const s = String(c.status ?? '').toLowerCase();
          return s.includes('termin') || s === 'completed' || s === 'archivé';
        });
        const toShow = completedOrAll.length > 0 ? completedOrAll : compData;
        setCompletedEvents(toShow.map((c: Record<string, unknown>) => ({
          name: String(c.name ?? ''),
          type: String(c.type ?? ''),
          participants: Number(c.current_participants ?? 0),
          completedAt: c.end_date ? new Date(String(c.end_date)).toLocaleDateString('fr-FR') : '',
        })));
      } else {
        setCompletedEvents([]);
      }

      // Fetch staff activity from audit logs
      const { data: auditData } = await supabase
        .from('audit_logs')
        .select('user_id, user_name, user_role, created_at')
        .order('created_at', { ascending: false })
        .limit(50);

      if (auditData && auditData.length > 0) {
        const staffMap: Record<string, { name: string; role: string; actions: number; lastActive: string }> = {};
        auditData.forEach((a: Record<string, unknown>) => {
          const uid = String(a.user_id ?? a.user_name ?? '');
          if (!staffMap[uid]) {
            staffMap[uid] = {
              name: String(a.user_name ?? uid),
              role: String(a.user_role ?? ''),
              actions: 0,
              lastActive: String(a.created_at ?? ''),
            };
          }
          staffMap[uid].actions++;
        });
        const staffArr = Object.values(staffMap).slice(0, 5).map((s) => ({
          ...s,
          lastActive: s.lastActive ? new Date(s.lastActive).toLocaleDateString('fr-FR') : '',
        }));
        setStaffActivity(staffArr);
      } else {
        setStaffActivity([]);
      }

      // Fetch notification delivery metrics
      const { data: notifData } = await supabase
        .from('notifications')
        .select('channel:type')
        .limit(500);

      if (notifData && notifData.length > 0) {
        const channelMap: Record<string, { sent: number; delivered: number; failed: number }> = {};
        notifData.forEach((n: Record<string, unknown>) => {
          const ch = String(n.channel ?? 'App');
          if (!channelMap[ch]) channelMap[ch] = { sent: 0, delivered: 0, failed: 0 };
          channelMap[ch].sent++;
          const st = String(n.status ?? '').toLowerCase();
          if (st === 'delivered' || st === 'sent' || st === 'read') channelMap[ch].delivered++;
          else if (st === 'failed' || st === 'error') channelMap[ch].failed++;
          else channelMap[ch].delivered++;
        });
        setAlertMetrics(Object.entries(channelMap).map(([channel, v]) => ({ channel, ...v })));
      } else {
        setAlertMetrics([]);
      }

      setLoading(false);
    };

    fetchData();
  }, []);

  const totalCertThisMonth = certifications.length;
  const validatedCount = certifications.filter((c) => c.status === 'validated').length;
  const totalAlertsSent = alertMetrics.reduce((s, a) => s + a.sent, 0);
  const totalAlertsDelivered = alertMetrics.reduce((s, a) => s + a.delivered, 0);
  const deliveryRate = totalAlertsSent > 0 ? Math.round((totalAlertsDelivered / totalAlertsSent) * 100) : 0;

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-1 h-6 rounded-full bg-primary-500" />
          <h2 className="text-lg font-700 text-navy-900">Rapports Fédéraux</h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-48 bg-navy-50 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-1 h-6 rounded-full bg-primary-500" />
        <h2 className="text-lg font-700 text-navy-900">Rapports Fédéraux</h2>
        <span className="px-2.5 py-0.5 rounded-full bg-primary-50 text-primary-600 text-xs font-600 border border-primary-200">
          Ce mois
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

        {/* Panel 1: Athlete Certifications */}
        <div className="bg-white rounded-xl border border-slate-200 card-shadow overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-orange-100">
                <Award size={16} className="text-primary-600" />
              </div>
              <div>
                <h3 className="text-sm font-700 text-navy-900">Certifications Athlètes</h3>
                <p className="text-xs text-navy-400">Récentes</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-2xl font-800 text-navy-900 font-tabular">{totalCertThisMonth}</p>
              <p className="text-xs text-secondary-600 font-500">{validatedCount} validées</p>
            </div>
          </div>
          {certifications.length === 0 ? (
            <div className="flex items-center justify-center py-8 text-navy-400 text-sm">Aucune certification récente</div>
          ) : (
            <div className="divide-y divide-slate-50">
              {certifications.map((cert, i) => (
                <div key={i} className="flex items-center justify-between px-5 py-3 hover:bg-slate-50 transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary-400 to-primary-600 flex items-center justify-center text-white text-xs font-700 shrink-0">
                      {cert.name.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-600 text-navy-800 truncate">{cert.name}</p>
                      <p className="text-xs text-navy-400 truncate">{cert.type}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 ml-2">
                    <span className="text-xs text-navy-400">{cert.date}</span>
                    {cert.status === 'validated' ? (
                      <CheckCircle size={14} className="text-secondary-600" />
                    ) : (
                      <Clock size={14} className="text-amber-500" />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Panel 2: Events Completed */}
        <div className="bg-white rounded-xl border border-slate-200 card-shadow overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-green-100">
                <CalendarCheck size={16} className="text-secondary-600" />
              </div>
              <div>
                <h3 className="text-sm font-700 text-navy-900">Événements Complétés</h3>
                <p className="text-xs text-navy-400">Récents</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-2xl font-800 text-navy-900 font-tabular">{completedEvents.length}</p>
              <p className="text-xs text-secondary-600 font-500">
                {completedEvents.reduce((s, e) => s + e.participants, 0)} participants
              </p>
            </div>
          </div>
          {completedEvents.length === 0 ? (
            <div className="flex items-center justify-center py-8 text-navy-400 text-sm">Aucun événement complété</div>
          ) : (
            <div className="divide-y divide-slate-50">
              {completedEvents.map((event, i) => (
                <div key={i} className="flex items-center justify-between px-5 py-3.5 hover:bg-slate-50 transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`px-2 py-0.5 rounded-md text-xs font-600 shrink-0 ${eventTypeColor[event.type] ?? 'bg-slate-100 text-slate-600'}`}>
                      {event.type}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-600 text-navy-800 truncate">{event.name}</p>
                      <p className="text-xs text-navy-400">{event.participants} participants · {event.completedAt}</p>
                    </div>
                  </div>
                  <CheckCircle size={15} className="text-secondary-600 shrink-0 ml-2" />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Panel 3: Staff Activity */}
        <div className="bg-white rounded-xl border border-slate-200 card-shadow overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-blue-100">
                <Users2 size={16} className="text-blue-600" />
              </div>
              <div>
                <h3 className="text-sm font-700 text-navy-900">Activité du Staff</h3>
                <p className="text-xs text-navy-400">Actions récentes</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-2xl font-800 text-navy-900 font-tabular">
                {staffActivity.reduce((s, st) => s + st.actions, 0)}
              </p>
              <p className="text-xs text-blue-600 font-500">actions totales</p>
            </div>
          </div>
          {staffActivity.length === 0 ? (
            <div className="flex items-center justify-center py-8 text-navy-400 text-sm">Aucune activité récente</div>
          ) : (
            <div className="divide-y divide-slate-50">
              {staffActivity.map((member, i) => (
                <div key={i} className="flex items-center justify-between px-5 py-3 hover:bg-slate-50 transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center text-white text-xs font-700 shrink-0">
                      {member.name.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-600 text-navy-800 truncate">{member.name}</p>
                      <p className="text-xs text-navy-400 truncate">{member.role}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0 ml-2">
                    <p className="text-sm font-700 text-navy-800 font-tabular">{member.actions} <span className="text-xs font-500 text-navy-400">actions</span></p>
                    <p className="text-xs text-navy-400">{member.lastActive}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Panel 4: Alert Delivery Metrics */}
        <div className="bg-white rounded-xl border border-slate-200 card-shadow overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-purple-100">
                <Bell size={16} className="text-purple-600" />
              </div>
              <div>
                <h3 className="text-sm font-700 text-navy-900">Métriques d&apos;Alertes</h3>
                <p className="text-xs text-navy-400">Livraison</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-2xl font-800 text-navy-900 font-tabular">{deliveryRate}%</p>
              <p className="text-xs text-secondary-600 font-500">taux de livraison</p>
            </div>
          </div>
          {alertMetrics.length > 0 && (
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-100 flex items-center gap-4 text-xs">
              <div className="flex items-center gap-1.5">
                <TrendingUp size={12} className="text-navy-500" />
                <span className="text-navy-500 font-500">{formatNumber(totalAlertsSent)} envoyées</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle size={12} className="text-secondary-600" />
                <span className="text-secondary-600 font-500">{formatNumber(totalAlertsDelivered)} livrées</span>
              </div>
              <div className="flex items-center gap-1.5">
                <XCircle size={12} className="text-red-500" />
                <span className="text-red-500 font-500">{formatNumber(totalAlertsSent - totalAlertsDelivered)} échouées</span>
              </div>
            </div>
          )}
          {alertMetrics.length === 0 ? (
            <div className="flex items-center justify-center py-8 text-navy-400 text-sm">Aucune métrique disponible</div>
          ) : (
            <div className="divide-y divide-slate-50">
              {alertMetrics.map((alert, i) => {
                const rate = alert.sent > 0 ? Math.round((alert.delivered / alert.sent) * 100) : 0;
                const barColor = rate >= 98 ? 'bg-secondary-500' : rate >= 90 ? 'bg-amber-400' : 'bg-red-400';
                return (
                  <div key={i} className="px-5 py-3.5 hover:bg-slate-50 transition-colors">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-600 text-navy-800">{alert.channel}</span>
                      <span className="text-sm font-700 text-navy-800 font-tabular">{rate}%</span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-navy-400 mb-2">
                      <span>{formatNumber(alert.sent)} envoyées</span>
                      <span>·</span>
                      <span className="text-secondary-600">{formatNumber(alert.delivered)} livrées</span>
                      {alert.failed > 0 && <><span>·</span><span className="text-red-500">{formatNumber(alert.failed)} échouées</span></>}
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${barColor}`} style={{ width: `${rate}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
