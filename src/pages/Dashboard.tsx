import { useEffect, useState } from 'react';
import { MainLayout } from '@/components/MainLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useI18n } from '@/context/I18nProvider';
import { dbStore } from '@/services/store';
import { formatFCFA } from '@/types/database';
import { Link } from 'react-router-dom';
import {
  Tractor,
  Sprout,
  CheckSquare,
  Package,
  TrendingUp,
  TrendingDown,
  DollarSign,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Users,
  CalendarClock,
  Wallet,
  CheckCircle2,
  Circle,
  X,
  History,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { Carousel, CarouselContent, CarouselItem, CarouselPrevious, CarouselNext } from '@/components/ui/carousel';
import type { Worker } from '@/types/database';

/** Label a `YYYY-MM` month key as a readable localized month + year. */
const formatMonthLabel = (yearMonth: string, localeTag: string): string => {
  const [year, month] = yearMonth.split('-').map(Number);
  return new Date(year, (month || 1) - 1, 1).toLocaleDateString(localeTag, { month: 'long', year: 'numeric' });
};

/** How many workers to show per slide in the paginated worker-force carousel. */
const WORKERS_PER_SLIDE = 5;

export default function Dashboard() {
  const { t, locale } = useI18n();
  const [, setTick] = useState(0);
  const [onboardingDismissed, setOnboardingDismissed] = useState(() => {
    try {
      return localStorage.getItem('agri_onboarding_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const localeTag = locale === 'en' ? 'en-US' : 'fr-FR';

  const roleLabels: Record<string, string> = {
    field_worker: 'Ouvrier', agronomist: 'Agronome', machine_operator: 'Conducteur', supervisor: 'Chef d\'équipe',
  };

  useEffect(() => {
    return dbStore.subscribe(() => setTick((prev) => prev + 1));
  }, []);

  const farms = dbStore.getFarms();
  const plots = dbStore.getPlots();
  const crops = dbStore.getCropCycles();
  const inventory = dbStore.getInventory();
  const workers = dbStore.getWorkers();
  const tasks = dbStore.getTasks();
  const financials = dbStore.getFinancials();
  const harvests = dbStore.getHarvests();

  const activeWorkersCount = workers.filter((w) => w.is_active).length;
  const inactiveWorkersCount = workers.length - activeWorkersCount;

  // Calculations
  const activeCropsCount = crops.filter((c) => c.status === 'planted' || c.status === 'growing').length;
  const pendingTasksCount = tasks.filter((t) => t.status === 'pending' || t.status === 'in_progress').length;
  
  const totalInventoryValue = inventory.reduce((sum, item) => sum + item.quantity * item.price_per_unit, 0);

  const totalIncome = financials
    .filter((f) => f.type === 'income')
    .reduce((sum, f) => sum + f.amount, 0);

  const totalExpenses = financials
    .filter((f) => f.type === 'expense')
    .reduce((sum, f) => sum + f.amount, 0);

  const totalInvestorFunding = financials
    .filter((f) => f.type === 'investment')
    .reduce((sum, f) => sum + f.amount, 0);

  const netProfit = totalIncome - totalExpenses;
  const netCashFlow = netProfit + totalInvestorFunding;

  const totalWagesPaid =
    tasks
      .filter((t) => t.status !== 'cancelled')
      .reduce((sum, task) => sum + (task.advance_amount || 0), 0) +
    tasks
      .filter((t) => t.wage_paid)
      .reduce((sum, task) => sum + Math.max(0, (task.wage_amount || 0) - (task.advance_amount || 0)), 0);

  const totalWagesPending = tasks
    .filter((t) => !t.wage_paid && t.status !== 'cancelled')
    .reduce((sum, task) => sum + Math.max(0, (task.wage_amount || 0) - (task.advance_amount || 0)), 0);

  // --- Actionable alerts ("À surveiller") ---------------------------------
  const todayStr = new Date().toISOString().split('T')[0];
  const in14Days = new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0];
  const isOpenTask = (task: (typeof tasks)[number]) => task.status === 'pending' || task.status === 'in_progress';
  const overdueTasks = tasks.filter((task) => isOpenTask(task) && task.due_date && task.due_date < todayStr);
  const dueTodayTasks = tasks.filter((task) => isOpenTask(task) && task.due_date === todayStr);
  const unpaidWageTasks = tasks.filter(
    (task) => !task.wage_paid && task.status !== 'cancelled' && Math.max(0, (task.wage_amount || 0) - (task.advance_amount || 0)) > 0,
  );
  const lowStockItems = inventory.filter((item) => item.quantity <= 10);
  const upcomingHarvests = crops.filter(
    (c) => (c.status === 'planted' || c.status === 'growing') && c.expected_harvest_date && c.expected_harvest_date <= in14Days,
  );

  const joinNames = (names: string[]) => {
    const shown = names.slice(0, 2).join(', ');
    return names.length > 2 ? `${shown} +${names.length - 2}` : shown;
  };

  const alerts: Array<{
    key: string;
    icon: React.ReactNode;
    iconClass: string;
    title: string;
    detail: string;
    to: string;
    count: number;
  }> = [];
  if (overdueTasks.length > 0) {
    alerts.push({
      key: 'overdue',
      icon: <AlertTriangle className="h-4 w-4" />,
      iconClass: 'bg-red-100 text-red-600',
      title: t('dashboard.overdueTasks'),
      detail: joinNames(overdueTasks.map((task) => task.title)),
      to: '/dashboard/tasks',
      count: overdueTasks.length,
    });
  }
  if (dueTodayTasks.length > 0) {
    alerts.push({
      key: 'due-today',
      icon: <CalendarClock className="h-4 w-4" />,
      iconClass: 'bg-amber-100 text-amber-600',
      title: t('dashboard.dueTodayTasks'),
      detail: joinNames(dueTodayTasks.map((task) => task.title)),
      to: '/dashboard/tasks',
      count: dueTodayTasks.length,
    });
  }
  if (unpaidWageTasks.length > 0) {
    alerts.push({
      key: 'unpaid',
      icon: <Wallet className="h-4 w-4" />,
      iconClass: 'bg-amber-100 text-amber-600',
      title: t('dashboard.unpaidWages'),
      detail: `${formatFCFA(totalWagesPending)} · ${unpaidWageTasks.length}`,
      to: '/dashboard/financials',
      count: unpaidWageTasks.length,
    });
  }
  if (lowStockItems.length > 0) {
    alerts.push({
      key: 'low-stock',
      icon: <Package className="h-4 w-4" />,
      iconClass: 'bg-indigo-100 text-indigo-600',
      title: t('dashboard.lowStock'),
      detail: joinNames(lowStockItems.map((item) => item.name)),
      to: '/dashboard/inventory',
      count: lowStockItems.length,
    });
  }
  if (upcomingHarvests.length > 0) {
    alerts.push({
      key: 'harvests',
      icon: <Sprout className="h-4 w-4" />,
      iconClass: 'bg-emerald-100 text-emerald-600',
      title: t('dashboard.harvestsSoon'),
      detail: joinNames(upcomingHarvests.map((c) => `${c.crop_name} — ${c.expected_harvest_date}`)),
      to: '/dashboard/crops',
      count: upcomingHarvests.length,
    });
  }
  const alertsTotal = alerts.reduce((sum, a) => sum + a.count, 0);

  // --- Profitability per crop cycle (same definition as the Crops page) ---
  const cycleProfitability = crops
    .map((c) => {
      const cycleHarvests = harvests.filter((h) => h.crop_cycle_id === c.id);
      const revenue = cycleHarvests.length > 0
        ? cycleHarvests.reduce((sum, h) => sum + (h.revenue_fcfa || 0), 0)
        : (c.revenue_fcfa || 0);
      const cost = c.estimated_cost_fcfa || 0;
      const margin = revenue - cost;
      const coverage = cost > 0 ? Math.min(100, Math.round((revenue / cost) * 100)) : (revenue > 0 ? 100 : 0);
      const plot = plots.find((p) => p.id === c.plot_id);
      return { ...c, revenue, cost, margin, coverage, plotName: plot?.name || '—' };
    })
    .sort((a, b) => b.margin - a.margin)
    .slice(0, 6);

  // --- Onboarding checklist + recent activity -----------------------------
  const onboardingSteps = [
    { done: farms.length > 0, label: t('dashboard.onboardingFarm'), to: '/dashboard/farms' },
    { done: plots.length > 0, label: t('dashboard.onboardingPlot'), to: '/dashboard/plots' },
    { done: workers.length > 0, label: t('dashboard.onboardingWorker'), to: '/dashboard/workers' },
    { done: tasks.length > 0, label: t('dashboard.onboardingTask'), to: '/dashboard/tasks' },
    { done: harvests.length > 0 || financials.length > 0, label: t('dashboard.onboardingRecord'), to: '/dashboard/financials' },
  ];
  const onboardingComplete = onboardingSteps.every((step) => step.done);
  const dismissOnboarding = () => {
    try {
      localStorage.setItem('agri_onboarding_dismissed', '1');
    } catch {
      /* storage unavailable */
    }
    setOnboardingDismissed(true);
  };

  const activityLog = dbStore.getActivityLog().slice(0, 6);
  const activityEntityLabels: Record<string, string> = {
    farms: t('layout.sidebar.farms'),
    plots: t('layout.sidebar.plots'),
    crop_cycles: t('layout.sidebar.crops'),
    harvests: t('layout.sidebar.crops'),
    contacts: t('layout.sidebar.contacts'),
    inventory: t('layout.sidebar.inventory'),
    workers: t('layout.sidebar.workers'),
    tasks: t('layout.sidebar.tasks'),
    financials: t('layout.sidebar.financials'),
    investments: t('layout.sidebar.investments'),
  };
  const activityActionLabels: Record<string, string> = {
    created: t('dashboard.activityCreated'),
    updated: t('dashboard.activityUpdated'),
    deleted: t('dashboard.activityDeleted'),
  };

  const recentTasks = [...tasks].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

  // Paginated worker force: chunk workers into horizontal slides of WORKERS_PER_SLIDE rows.
  const workerSlides: Worker[][] = [];
  for (let i = 0; i < workers.length; i += WORKERS_PER_SLIDE) {
    workerSlides.push(workers.slice(i, i + WORKERS_PER_SLIDE));
  }

  // Monthly Financial Summary — actual income vs expense per month from real records.
  const chartData = (() => {
    const byMonth = new Map<string, { Recettes: number; Dépenses: number }>();
    for (const f of financials) {
      if (!f.date) continue;
      const key = f.date.slice(0, 7); // YYYY-MM
      if (!/^\d{4}-\d{2}$/.test(key)) continue;
      const bucket = byMonth.get(key) ?? { Recettes: 0, Dépenses: 0 };
      if (f.type === 'income') bucket.Recettes += f.amount;
      else if (f.type === 'expense') bucket.Dépenses += f.amount;
      // investments are not part of the monthly revenue/expense chart
      byMonth.set(key, bucket);
    }
    return [...byMonth.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([key, amounts]) => ({ name: formatMonthLabel(key, localeTag), ...amounts }));
  })();

  // Pie Chart for Crop Breakdown — real share of cultivated area per crop
  // (falls back to cycle counts when plot sizes are unknown).
  const cropDistribution = (() => {
    const byCrop = new Map<string, number>();
    for (const c of crops) {
      const plot = plots.find((p) => p.id === c.plot_id);
      byCrop.set(c.crop_name, (byCrop.get(c.crop_name) || 0) + (plot?.size_in_hectares || 0));
    }
    let total = [...byCrop.values()].reduce((sum, v) => sum + v, 0);
    if (total <= 0) {
      byCrop.clear();
      for (const c of crops) byCrop.set(c.crop_name, (byCrop.get(c.crop_name) || 0) + 1);
      total = crops.length;
    }
    if (total <= 0) return [];
    return [...byCrop.entries()]
      .map(([name, weight]) => ({ name, value: Math.round((weight / total) * 1000) / 10 }))
      .sort((a, b) => b.value - a.value);
  })();
  const COLORS = ['#16a34a', '#ef4444', '#f59e0b', '#3b82f6', '#8b5cf6', '#06b6d4', '#ec4899', '#84cc16'];

  return (
    <MainLayout>
      <div className="space-y-6">
        {/* Banner */}
        <div className="bg-gradient-to-r from-emerald-800 via-emerald-700 to-teal-800 rounded-2xl p-5 sm:p-6 text-white shadow-xl relative overflow-hidden">
          <div className="absolute -right-10 -bottom-10 opacity-10 text-9xl select-none">
            🌾
          </div>
          <div className="relative z-10 space-y-2">
            <div className="flex items-center space-x-2">
              <Badge className="bg-yellow-400 text-slate-900 font-extrabold hover:bg-yellow-300">
                F
              </Badge>
              <span className="text-xs text-emerald-200">Système de Gestion Agricole</span>
            </div>
            <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight">
              {t('dashboard.welcome')}
            </h1>
            <p className="text-emerald-100 text-sm max-w-xl">
              {t('dashboard.subtitle')}
            </p>
          </div>
        </div>

        {/* Onboarding checklist */}
        {!onboardingDismissed && (
          <Card className="border-emerald-200 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="flex items-center gap-2 text-base font-bold">
                <Sprout className="h-5 w-5 text-emerald-600" />
                {t('dashboard.onboardingTitle')}
              </CardTitle>
              <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('dashboard.onboardingDismiss')} onClick={dismissOnboarding}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent>
              {onboardingComplete ? (
                <div className="flex items-center gap-2 text-sm font-medium text-emerald-700">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  {t('dashboard.onboardingDone')}
                </div>
              ) : (
                <ul className="space-y-2">
                  {onboardingSteps.map((step) => (
                    <li key={step.label}>
                      <Link to={step.to} className="group flex items-center gap-2.5 text-sm">
                        {step.done ? (
                          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />
                        ) : (
                          <Circle className="h-5 w-5 shrink-0 text-slate-300" />
                        )}
                        <span className={step.done ? 'text-slate-400 line-through' : 'font-medium text-slate-700 group-hover:text-emerald-700 dark:text-slate-200'}>
                          {step.label}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}

        {/* High Level Stat Cards Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <Card className="border-l-4 border-l-emerald-500 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                {t('dashboard.totalFarms')}
              </CardTitle>
              <Tractor className="h-5 w-5 text-emerald-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-slate-900 dark:text-white">
                {farms.length}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {plots.length} {t('dashboard.totalPlots').toLowerCase()}
              </p>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-blue-500 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                {t('dashboard.activeCropCycles')}
              </CardTitle>
              <Sprout className="h-5 w-5 text-blue-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-slate-900 dark:text-white">
                {activeCropsCount}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Sur {crops.length} cycles déclarés
              </p>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-amber-500 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                {t('dashboard.pendingTasks')}
              </CardTitle>
              <CheckSquare className="h-5 w-5 text-amber-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-slate-900 dark:text-white">
                {pendingTasksCount}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {workers.length} {t('dashboard.totalWorkers').toLowerCase()}
              </p>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-teal-500 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                {t('dashboard.totalWorkers')}
              </CardTitle>
              <Users className="h-5 w-5 text-teal-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-slate-900 dark:text-white">
                {workers.length}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {activeWorkersCount} actifs · {inactiveWorkersCount} inactifs
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <Card className="border-l-4 border-l-indigo-500 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                {t('dashboard.inventoryValue')}
              </CardTitle>
              <Package className="h-5 w-5 text-indigo-600" />
            </CardHeader>
            <CardContent>
              <div className="text-lg font-bold text-slate-900 dark:text-white truncate">
                {formatFCFA(totalInventoryValue)}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {inventory.length} références d'intrants
              </p>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-emerald-500 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                {t('dashboard.totalWagesPaid')}
              </CardTitle>
              <DollarSign className="h-5 w-5 text-emerald-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-slate-900 dark:text-white">
                {formatFCFA(totalWagesPaid)}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {t('dashboard.paidWagesDetail')}
              </p>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-amber-500 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                {t('dashboard.totalOutstandingWages')}
              </CardTitle>
              <AlertTriangle className="h-5 w-5 text-amber-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-slate-900 dark:text-white">
                {formatFCFA(totalWagesPending)}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {t('dashboard.outstandingWagesDetail')}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Financial Summary Banner Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 uppercase">
                  {t('dashboard.monthlyIncome')}
                </p>
                <p className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-1">
                  {formatFCFA(totalIncome)}
                </p>
              </div>
              <div className="p-3 bg-emerald-500 text-white rounded-xl shadow-md">
                <TrendingUp className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-rose-800 dark:text-rose-300 uppercase">
                  {t('dashboard.monthlyExpenses')}
                </p>
                <p className="text-2xl font-extrabold text-rose-700 dark:text-rose-400 mt-1">
                  {formatFCFA(totalExpenses)}
                </p>
              </div>
              <div className="p-3 bg-rose-500 text-white rounded-xl shadow-md">
                <TrendingDown className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>

          <Card className={`border ${netCashFlow >= 0 ? 'bg-blue-50 border-blue-200' : 'bg-amber-50 border-amber-200'}`}>
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-700 uppercase">
                  {t('dashboard.netCashFlow')}
                </p>
                <p className={`text-2xl font-extrabold mt-1 ${netCashFlow >= 0 ? 'text-blue-700' : 'text-amber-700'}`}>
                  {formatFCFA(netCashFlow)}
                </p>
              </div>
              <div className={`p-3 text-white rounded-xl shadow-md ${netCashFlow >= 0 ? 'bg-blue-600' : 'bg-amber-600'}`}>
                <DollarSign className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Actionable alerts */}
        <Card className="shadow-sm border-amber-200">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              {t('dashboard.alertsTitle')}
            </CardTitle>
            {alerts.length > 0 && (
              <Badge className="bg-red-600 text-white hover:bg-red-700">{alertsTotal}</Badge>
            )}
          </CardHeader>
          <CardContent>
            {alerts.length === 0 ? (
              <div className="flex items-center gap-2 py-2 text-sm text-slate-500">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />
                {t('dashboard.alertsEmpty')}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {alerts.map((alert) => (
                  <Link key={alert.key} to={alert.to} className="group flex items-center gap-3 py-3">
                    <span className={`shrink-0 rounded-lg p-2 ${alert.iconClass}`}>{alert.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
                        {alert.title}
                        <Badge variant="secondary" className="ml-2">{alert.count}</Badge>
                      </span>
                      <span className="block truncate text-xs text-slate-500" title={alert.detail}>
                        {alert.detail}
                      </span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-emerald-600" />
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Charts & Interactive Section */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Financial Bar Chart */}
          <Card className="lg:col-span-2 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <BarChart3 className="h-5 w-5 text-emerald-600" />
                  {t('dashboard.financialChartTitle')}
                </CardTitle>
                <CardDescription>
                  Comparatif des revenus de vente vs dépenses opérationnelles
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link to="/dashboard/financials">
                  Voir Détails <ArrowRight className="ml-1 h-3.5 w-3.5" />
                </Link>
              </Button>
            </CardHeader>
            <CardContent>
              <div className="h-72 w-full pt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <XAxis dataKey="name" stroke="#888888" fontSize={12} tickLine={false} />
                    <YAxis
                      stroke="#888888"
                      fontSize={11}
                      tickLine={false}
                      tickFormatter={(value) => `${(value / 1000000).toFixed(1)}M`}
                    />
                    <Tooltip
                      formatter={(value: number | string) => [formatFCFA(Number(value)), '']}
                      contentStyle={{ backgroundColor: '#0f172a', borderRadius: '8px', color: '#fff' }}
                    />
                    <Legend />
                    <Bar dataKey="Recettes" fill="#16a34a" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Dépenses" fill="#ef4444" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          {/* Crop Distribution Pie Chart */}
          <Card className="shadow-sm flex flex-col">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Sprout className="h-5 w-5 text-emerald-600" />
                {t('dashboard.cropProductionTitle')}
              </CardTitle>
              <CardDescription>Part de superficie cultivée (%)</CardDescription>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col items-center justify-center">
              {cropDistribution.length === 0 ? (
                <p className="py-8 text-sm text-slate-500">{t('common.noData')}</p>
              ) : (
                <>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={cropDistribution}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {cropDistribution.map((_entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap justify-center gap-3 mt-2 text-xs">
                {cropDistribution.map((item, idx) => (
                  <div key={item.name} className="flex items-center space-x-1.5">
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: COLORS[idx] }} />
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {item.name} ({item.value}%)
                    </span>
                  </div>
                ))}
              </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Profitability per crop cycle */}
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Sprout className="h-5 w-5 text-emerald-600" />
                {t('dashboard.profitabilityTitle')}
              </CardTitle>
              <CardDescription>{t('dashboard.profitabilityDesc')}</CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link to="/dashboard/crops">
                {t('dashboard.viewCycles')} <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {cycleProfitability.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">{t('common.noData')}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('dashboard.activeCropCycles')}</TableHead>
                    <TableHead className="text-right">{t('dashboard.revenue')}</TableHead>
                    <TableHead className="text-right">{t('dashboard.estimatedCost')}</TableHead>
                    <TableHead className="text-right">{t('dashboard.margin')}</TableHead>
                    <TableHead>{t('dashboard.costCoverage')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cycleProfitability.map((cycle) => (
                    <TableRow key={cycle.id}>
                      <TableCell>
                        <span className="font-medium text-slate-800 dark:text-slate-100">{cycle.crop_name}</span>
                        <span className="block text-xs text-slate-500">
                          {cycle.plotName}{cycle.variety ? ` • ${cycle.variety}` : ''}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">{formatFCFA(cycle.revenue)}</TableCell>
                      <TableCell className="text-right">{formatFCFA(cycle.cost)}</TableCell>
                      <TableCell className="text-right">
                        <Badge className={cycle.margin >= 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}>
                          {formatFCFA(cycle.margin)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex min-w-[130px] items-center gap-2">
                          <div className="h-2 w-24 overflow-hidden rounded bg-slate-200 dark:bg-slate-700">
                            <div
                              className={`h-full ${cycle.coverage >= 100 ? 'bg-emerald-500' : cycle.coverage >= 50 ? 'bg-amber-500' : 'bg-rose-500'}`}
                              style={{ width: `${cycle.coverage}%` }}
                            />
                          </div>
                          <span className="text-xs text-slate-500">{cycle.coverage}%</span>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Recent activity (audit trail) */}
        <Card className="shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base font-bold">
              <History className="h-5 w-5 text-emerald-600" />
              {t('dashboard.activityTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {activityLog.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500">{t('dashboard.activityEmpty')}</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {activityLog.map((entry, idx) => (
                  <div key={`${entry.ts}-${idx}`} className="flex items-center gap-3 py-2.5">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${entry.action === 'created' ? 'bg-emerald-500' : entry.action === 'updated' ? 'bg-blue-500' : 'bg-red-400'}`} />
                    <span className="min-w-0 flex-1 truncate text-sm text-slate-700 dark:text-slate-200">
                      <strong>{activityActionLabels[entry.action] || entry.action}</strong>
                      {' · '}{activityEntityLabels[entry.entity] || entry.entity}
                      {' · '}{entry.label}
                    </span>
                    <span className="shrink-0 text-xs text-slate-400">
                      {new Date(entry.ts).toLocaleString(localeTag, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Tasks & Workers Overview */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Recent Tasks List */}
          <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <CheckSquare className="h-5 w-5 text-emerald-600" />
                {t('dashboard.recentTasks')}
              </CardTitle>
              <Button variant="ghost" size="sm" asChild>
                <Link to="/dashboard/tasks">Voir Tout</Link>
              </Button>
            </CardHeader>
            <CardContent className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentTasks.slice(0, 4).map((task) => (
                <div key={task.id} className="py-3 flex items-center justify-between">
                  <div className="space-y-0.5 max-w-[70%]">
                    <p className="font-semibold text-sm text-slate-800 dark:text-slate-200 truncate">
                      {task.title}
                    </p>
                    <p className="text-xs text-slate-500">
                      Limite: {task.due_date}
                    </p>
                  </div>
                  <Badge
                    variant={
                      task.status === 'completed'
                        ? 'default'
                        : task.status === 'in_progress'
                        ? 'secondary'
                        : 'outline'
                    }
                  >
                    {task.status === 'completed'
                      ? 'Terminée'
                      : task.status === 'in_progress'
                      ? 'En Cours'
                      : 'En Attente'}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Workers Overview */}
          <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Users className="h-5 w-5 text-teal-600" />
                {t('dashboard.totalWorkers')}
              </CardTitle>
              <Button variant="ghost" size="sm" asChild>
                <Link to="/dashboard/workers">Gérer les ouvriers</Link>
              </Button>
            </CardHeader>
            <CardContent>
              {workers.length === 0 ? (
                <p className="text-sm text-slate-500 py-4 text-center">Aucun ouvrier enregistré.</p>
              ) : (
                <Carousel orientation="horizontal" className="w-full px-10">
                  <CarouselContent>
                    {workerSlides.map((slide, slideIndex) => (
                      <CarouselItem key={slideIndex} className="basis-full">
                        <div className="overflow-x-auto">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Nom</TableHead>
                                <TableHead>Rôle</TableHead>
                                <TableHead>Téléphone</TableHead>
                                <TableHead>Tâches</TableHead>
                                <TableHead>Statut</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {slide.map((w) => (
                                <TableRow key={w.id}>
                                  <TableCell className="font-medium text-slate-800 dark:text-slate-200">{w.name}</TableCell>
                                  <TableCell>
                                    <Badge variant="secondary">{roleLabels[w.role] || w.role}</Badge>
                                  </TableCell>
                                  <TableCell className="text-slate-500">{w.phone_number}</TableCell>
                                  <TableCell className="text-slate-500">{w.total_tasks_completed}</TableCell>
                                  <TableCell>
                                    <Badge className={w.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}>
                                      {w.is_active ? 'Actif' : 'Inactif'}
                                    </Badge>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      </CarouselItem>
                    ))}
                  </CarouselContent>
                  <CarouselPrevious className="left-0" />
                  <CarouselNext className="right-0" />
                </Carousel>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </MainLayout>
  );
}
