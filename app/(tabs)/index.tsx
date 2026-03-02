import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { collection, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import React, { useEffect, useState } from 'react';
import { Alert, Image, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { auth, db } from '../../firebaseConfig';

function getLocalYYYYMMDD(date: Date) {
  const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return d.toISOString().split('T')[0];
}

interface Habit {
  id: string;
  title: string;
  configType: string;
  selectedDays: number[];
  selectedDates: string[];
  createdAt: string;
  completedDates: string[];
  time?: string;
}

interface RoutineEvent {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  completed: boolean;
  color?: string;
}

interface Goal {
  id: string;
  name: string;
  completed: boolean;
  deadline?: string;
  hasProgress?: boolean;
  progress?: number;
  progressTotal?: number;
}

interface Book {
  id: string;
  title: string;
  author: string;
  coverUrl?: string;
  status: string;
  currentPage: number;
  totalPages: number;
}

function isHabitDay(habit: Habit, dateStr: string) {
  if (dateStr < habit.createdAt.substring(0, 10)) return false;
  if (habit.configType === 'daily') return true;
  if (habit.configType === 'specific_dates') return habit.selectedDates?.includes(dateStr);
  if (habit.configType === 'specific_days') {
    const parts = dateStr.split('-');
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return habit.selectedDays?.includes(d.getDay());
  }
  return false;
}

export default function DashboardScreen() {
  const router = useRouter();
  const userName = auth.currentUser?.email?.split('@')[0] || 'Usuário';

  interface DashTx { id: string; title: string; amount: number; type: string; category: string; date: string; time?: string; currency?: string; }

  const [totalIncome, setTotalIncome] = useState(0);
  const [totalExpense, setTotalExpense] = useState(0);
  const [totalPots, setTotalPots] = useState(0);
  const [healthScore, setHealthScore] = useState(0);
  const [allHabits, setAllHabits] = useState<Habit[]>([]);
  const [todayHabits, setTodayHabits] = useState<Habit[]>([]);
  const [todayEvents, setTodayEvents] = useState<RoutineEvent[]>([]);
  const [pendingGoals, setPendingGoals] = useState<Goal[]>([]);
  const [readingBooks, setReadingBooks] = useState<Book[]>([]);
  const [dashTxList, setDashTxList] = useState<DashTx[]>([]);
  const [dashTxLabel, setDashTxLabel] = useState('Próximas');
  const [completedGoalsCount, setCompletedGoalsCount] = useState(0);
  const [txExpanded, setTxExpanded] = useState(false);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;

    const qTx = query(collection(db, 'transactions'), where('userId', '==', user.uid));
    const unsubTx = onSnapshot(qTx, (snapshot) => {
      let income = 0; let expense = 0;
      let allIncome = 0; let allExpense = 0; // Total balance
      const now = new Date();
      const currentDateStr = getLocalYYYYMMDD(now);
      const currentHour = now.getHours().toString().padStart(2, '0');
      const currentMin = now.getMinutes().toString().padStart(2, '0');
      const currentTimeStr = `${currentHour}:${currentMin}`;
      const thisMonthPrefix = currentDateStr.substring(0, 7);

      // For upcoming/recent transactions
      const future7 = new Date(now); future7.setDate(future7.getDate() + 7);
      const future7Str = getLocalYYYYMMDD(future7);
      const past7 = new Date(now); past7.setDate(past7.getDate() - 7);
      const past7Str = getLocalYYYYMMDD(past7);
      const upcoming: DashTx[] = [];
      const recent: DashTx[] = [];

      snapshot.forEach(docSnap => {
        const d = docSnap.data();
        const tx: DashTx = { id: docSnap.id, title: d.title, amount: d.amount, type: d.type, category: d.category, date: d.date, time: d.time, currency: d.currency };
        let isFuture = false;
        if (d.date > currentDateStr) isFuture = true;
        else if (d.date === currentDateStr && (d.time || '00:00') > currentTimeStr) isFuture = true;

        if (!isFuture) {
          if (d.type === 'income') allIncome += d.amount;
          if (d.type === 'expense') allExpense += d.amount;

          if (d.date.startsWith(thisMonthPrefix)) {
            if (d.type === 'income') income += d.amount;
            if (d.type === 'expense') expense += d.amount;
          }
        }

        // Collect upcoming (today to +7 days)
        if (d.date >= currentDateStr && d.date <= future7Str) upcoming.push(tx);
        // Collect recent (past 7 days)
        if (d.date >= past7Str && d.date <= currentDateStr) recent.push(tx);
      });

      // Sort upcoming by date ascending, recent by date descending
      upcoming.sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
      recent.sort((a, b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || ''));

      if (upcoming.length > 0) {
        setDashTxList(upcoming.slice(0, 5));
        setDashTxLabel('Próximas');
      } else {
        setDashTxList(recent.slice(0, 5));
        setDashTxLabel('Recentes');
      }

      setTotalIncome(income);
      setTotalExpense(expense);
      // Hack carefully to store the all-time balance in a new state
      setCurrentBalanceState(allIncome - allExpense);

      let score = 50;
      if (income > 0) {
        const ratio = expense / income;
        if (ratio <= 0.5) score += 40;
        else if (ratio < 1) score += 20;
        else score -= 30;
      } else if (expense > 0) {
        score -= 30;
      }
      setHealthScore(Math.min(100, Math.max(0, score)));
    });

    const qPots = query(collection(db, 'pots'), where('userId', '==', user.uid));
    const unsubPots = onSnapshot(qPots, (snap) => {
      let sum = 0;
      snap.forEach(d => sum += d.data().balance || 0);
      setTotalPots(sum);
    });

    const todayStr = getLocalYYYYMMDD(new Date());
    const qHabits = query(collection(db, 'habits'), where('userId', '==', user.uid));
    const unsubHabits = onSnapshot(qHabits, (snap) => {
      const all: Habit[] = [];
      const today: Habit[] = [];
      snap.forEach(d => {
        const h = { id: d.id, ...d.data() } as Habit;
        all.push(h);
        if (isHabitDay(h, todayStr)) today.push(h);
      });
      setAllHabits(all);
      setTodayHabits(today);
    });

    const qEvents = query(collection(db, 'events'), where('userId', '==', user.uid));
    const unsubEvents = onSnapshot(qEvents, (snap) => {
      const events: RoutineEvent[] = [];
      snap.forEach(d => {
        const data = d.data();
        if (data.date === todayStr) {
          events.push({ id: d.id, ...data } as RoutineEvent);
        }
      });
      events.sort((a, b) => a.startTime.localeCompare(b.startTime));
      setTodayEvents(events);
    });

    const qGoals = query(collection(db, 'goals'), where('userId', '==', user.uid));
    const unsubGoals = onSnapshot(qGoals, (snap) => {
      const g: Goal[] = [];
      snap.forEach(d => g.push({ id: d.id, ...d.data() } as Goal));
      setPendingGoals(g.filter(x => !x.completed).slice(0, 4));
      setCompletedGoalsCount(g.filter(x => x.completed).length);
    });

    const qBooks = query(collection(db, 'books'), where('userId', '==', user.uid));
    const unsubBooks = onSnapshot(qBooks, (snap) => {
      const b: Book[] = [];
      snap.forEach(d => {
        const data = d.data();
        if (data.status === 'reading') {
          b.push({ id: d.id, ...data } as Book);
        }
      });
      setReadingBooks(b);
    });

    return () => {
      unsubTx(); unsubPots(); unsubHabits(); unsubEvents(); unsubGoals(); unsubBooks();
    };
  }, []);

  const [currentBalanceState, setCurrentBalanceState] = useState(0);

  const currentBalance = currentBalanceState;
  const formatBRL = (val: number) => val.toFixed(2).replace('.', ',');
  const todayStr = getLocalYYYYMMDD(new Date());
  const habitsTotal = todayHabits.length;
  const habitsDone = todayHabits.filter(h => h.completedDates?.includes(todayStr)).length;
  const habitsPercent = habitsTotal > 0 ? Math.round((habitsDone / habitsTotal) * 100) : 0;

  // Supreme streak calculation
  const supremeStreak = React.useMemo(() => {
    let streak = 0;
    const today = new Date();
    const allCompletedToday = habitsTotal > 0 && habitsDone >= habitsTotal;

    // Start from yesterday backwards
    let checkDate = new Date(today);
    checkDate.setDate(checkDate.getDate() - 1);
    let consecutiveEmpty = 0;

    for (let i = 0; i < 365; i++) {
      const dStr = getLocalYYYYMMDD(checkDate);
      const dayHabits = allHabits.filter(h => isHabitDay(h, dStr));

      if (dayHabits.length === 0) {
        consecutiveEmpty++;
        if (consecutiveEmpty > 7) break;
        checkDate.setDate(checkDate.getDate() - 1);
        continue;
      }

      consecutiveEmpty = 0;
      const allDone = dayHabits.every(h => h.completedDates?.includes(dStr));
      if (allDone) streak++;
      else break;
      checkDate.setDate(checkDate.getDate() - 1);
    }

    if (allCompletedToday) streak++;
    return streak;
  }, [allHabits, habitsTotal, habitsDone, todayStr]);

  const now = new Date();
  const dayNames = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const dateLabel = `${dayNames[now.getDay()]}, ${now.getDate()} ${monthNames[now.getMonth()]}`;

  return (
    <ScrollView className="flex-1 bg-slate-900" showsVerticalScrollIndicator={false}>
      {/* ── Header ── */}
      <View className="px-6 pt-16 pb-2">
        <View className="flex-row justify-between items-center">
          <View>
            <Text className="text-slate-500 text-xs font-bold uppercase tracking-widest">{dateLabel}</Text>
            <Text className="text-white text-3xl font-black mt-1">Olá, {userName}</Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/(tabs)/profile')}
            className="bg-slate-800 rounded-2xl p-3 border border-slate-700"
            style={{ elevation: 4 }}
          >
            <Feather name="user" size={20} color="#f8fafc" />
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Finance Card (Hero) ── */}
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => router.push('/(tabs)/finance')}
        className="mx-6 mt-4 rounded-3xl p-5 border border-slate-700 bg-slate-800"
        style={{ elevation: 6 }}
      >
        <View className="flex-row justify-between items-center mb-1">
          <View className="flex-row items-center">
            <View className="w-8 h-8 rounded-xl items-center justify-center mr-2" style={{ backgroundColor: 'rgba(99,102,241,0.15)' }}>
              <Feather name="dollar-sign" size={16} color="#818cf8" />
            </View>
            <Text className="text-slate-400 text-xs font-bold uppercase tracking-wider">Saldo Atual</Text>
          </View>
          <View className="rounded-lg px-2.5 py-1 flex-row items-center" style={{ backgroundColor: healthScore >= 60 ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)' }}>
            <Feather name="activity" size={10} color={healthScore >= 60 ? '#34d399' : '#f87171'} />
            <Text className="text-xs font-black ml-1" style={{ color: healthScore >= 60 ? '#34d399' : '#f87171' }}>{String(healthScore)}</Text>
          </View>
        </View>

        <Text className="text-white font-black mb-4" style={{ fontSize: 34 }}>R$ {formatBRL(currentBalance)}</Text>

        <View className="flex-row" style={{ gap: 10 }}>
          <View className="flex-1 bg-slate-900 rounded-2xl p-3">
            <View className="flex-row items-center mb-1">
              <Feather name="trending-up" size={11} color="#34d399" />
              <Text className="text-slate-500 text-[10px] font-bold uppercase ml-1">Receitas</Text>
            </View>
            <Text className="text-emerald-400 font-black text-sm">R$ {formatBRL(totalIncome)}</Text>
          </View>
          <View className="flex-1 bg-slate-900 rounded-2xl p-3">
            <View className="flex-row items-center mb-1">
              <Feather name="trending-down" size={11} color="#f87171" />
              <Text className="text-slate-500 text-[10px] font-bold uppercase ml-1">Despesas</Text>
            </View>
            <Text className="text-red-400 font-black text-sm">R$ {formatBRL(totalExpense)}</Text>
          </View>
        </View>

        {totalPots > 0 && (
          <View className="mt-3 flex-row justify-between items-center border-t border-slate-700 pt-3">
            <View className="flex-row items-center">
              <Feather name="box" size={13} color="#818cf8" />
              <Text className="text-slate-400 text-xs font-bold ml-2">Caixinhas</Text>
            </View>
            <Text className="text-white font-black text-xs">R$ {formatBRL(totalPots)}</Text>
          </View>
        )}
      </TouchableOpacity>

      {/* ── Upcoming / Recent Transactions (Dropdown) ── */}
      <View className="mx-6 mt-3 bg-slate-800 rounded-2xl border border-slate-700">
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => setTxExpanded(!txExpanded)}
          className="flex-row items-center justify-between p-4"
        >
          <View className="flex-row items-center">
            <View className="w-7 h-7 rounded-lg items-center justify-center mr-2" style={{ backgroundColor: 'rgba(99,102,241,0.15)' }}>
              <Feather name="clock" size={13} color="#818cf8" />
            </View>
            <Text className="text-white text-sm font-black">Movimentações {dashTxLabel}</Text>
            {dashTxList.length > 0 && (
              <View className="ml-2 rounded-md px-1.5 py-0.5" style={{ backgroundColor: 'rgba(99,102,241,0.15)' }}>
                <Text className="text-indigo-400 text-[10px] font-black">{String(dashTxList.length)}</Text>
              </View>
            )}
          </View>
          <Feather name={txExpanded ? 'chevron-up' : 'chevron-down'} size={16} color="#475569" />
        </TouchableOpacity>

        {txExpanded && (
          <TouchableOpacity activeOpacity={0.85} onPress={() => router.push('/(tabs)/finance')} className="px-4 pb-4">
            {dashTxList.length > 0 ? (
              <View style={{ gap: 2 }}>
                {dashTxList.map((tx, i) => {
                  const [y, m, d] = tx.date.split('-');
                  const dateFormatted = `${d}/${m}`;
                  const isIncome = tx.type === 'income';
                  let prefix = 'R$';
                  if (tx.currency === 'USD') prefix = '$';
                  if (tx.currency === 'EUR') prefix = '€';
                  return (
                    <View key={tx.id + i} className="flex-row items-center py-2.5" style={i < dashTxList.length - 1 ? { borderBottomWidth: 1, borderBottomColor: '#1e293b' } : {}}>
                      <View className="w-8 h-8 rounded-xl items-center justify-center mr-3"
                        style={{ backgroundColor: isIncome ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)' }}>
                        <Feather name={isIncome ? 'arrow-up-right' : 'arrow-down-left'} size={14} color={isIncome ? '#34d399' : '#f87171'} />
                      </View>
                      <View className="flex-1 mr-2">
                        <Text className="text-white text-xs font-bold" numberOfLines={1}>{tx.title}</Text>
                        <View className="flex-row items-center mt-0.5">
                          <Text className="text-slate-600 text-[10px] font-bold">{dateFormatted}</Text>
                          {tx.category ? (
                            <>
                              <Text className="text-slate-700 text-[10px] mx-1">•</Text>
                              <Text className="text-slate-600 text-[10px] font-bold">{tx.category}</Text>
                            </>
                          ) : null}
                        </View>
                      </View>
                      <Text className={`font-black text-xs ${isIncome ? 'text-emerald-400' : 'text-red-400'}`}>
                        {isIncome ? '+' : '-'}{prefix} {tx.amount.toFixed(2).replace('.', ',')}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ) : (
              <View className="items-center py-4">
                <Text className="text-slate-600 text-xs font-bold">Nenhuma movimentação encontrada</Text>
              </View>
            )}
          </TouchableOpacity>
        )}
      </View>

      {/* ── Gamification: Supreme Days + Stars ── */}
      <View className="flex-row px-6 mt-3" style={{ gap: 10 }}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => router.push('/(tabs)/routine')}
          className="flex-1 bg-slate-800 rounded-2xl p-4 border border-slate-700"
        >
          <View className="flex-row items-center mb-2">
            <View className="w-9 h-9 rounded-xl items-center justify-center mr-3" style={{ backgroundColor: 'rgba(245,158,11,0.12)' }}>
              <Text style={{ fontSize: 18 }}>🔥</Text>
            </View>
            <View>
              <Text className="text-amber-400 text-2xl font-black">{String(supremeStreak)}</Text>
              <Text className="text-slate-500 text-[10px] font-bold">{supremeStreak === 1 ? 'dia supremo' : 'dias supremos'}</Text>
            </View>
          </View>
          <View className="h-1.5 bg-slate-700 rounded-full overflow-hidden mt-1">
            <View className={`h-full rounded-full ${habitsTotal > 0 && habitsDone >= habitsTotal ? 'bg-amber-400' : 'bg-indigo-500'}`} style={{ width: `${habitsPercent}%` }} />
          </View>
          <Text className="text-slate-600 text-[9px] font-bold mt-1">{String(habitsDone)}/{String(habitsTotal)} hoje</Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => router.push('/(tabs)/goals')}
          className="flex-1 bg-slate-800 rounded-2xl p-4 border border-slate-700"
        >
          <View className="flex-row items-center mb-2">
            <View className="w-9 h-9 rounded-xl items-center justify-center mr-3" style={{ backgroundColor: 'rgba(234,179,8,0.12)' }}>
              <Text style={{ fontSize: 18 }}>⭐</Text>
            </View>
            <View>
              <Text className="text-yellow-400 text-2xl font-black">{String(completedGoalsCount)}</Text>
              <Text className="text-slate-500 text-[10px] font-bold">{completedGoalsCount === 1 ? 'estrela ganho' : 'estrelas ganhas'}</Text>
            </View>
          </View>
          <View className="flex-row items-center mt-1">
            <Feather name="target" size={10} color="#64748b" />
            <Text className="text-slate-600 text-[9px] font-bold ml-1">{String(pendingGoals.length)} meta{pendingGoals.length !== 1 ? 's' : ''} pendente{pendingGoals.length !== 1 ? 's' : ''}</Text>
          </View>
        </TouchableOpacity>
      </View>

      {/* ── Routine Section ── */}
      <View className="mt-5">
        <View className="flex-row justify-between items-center px-6 mb-3">
          <View className="flex-row items-center">
            <Text className="text-white text-lg font-black">Rotina de Hoje</Text>
            {habitsTotal > 0 && (
              <View className="ml-2 rounded-lg px-2 py-0.5" style={{ backgroundColor: 'rgba(99,102,241,0.15)' }}>
                <Text className="text-indigo-400 text-[10px] font-black">{String(habitsDone)}/{String(habitsTotal)}</Text>
              </View>
            )}
          </View>
          <TouchableOpacity onPress={() => router.push('/(tabs)/routine')}>
            <Text className="text-indigo-400 text-xs font-bold">Ver tudo</Text>
          </TouchableOpacity>
        </View>

        {todayHabits.length > 0 || todayEvents.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 24, gap: 10 }}>
            {todayHabits.map(h => {
              const done = h.completedDates?.includes(todayStr);
              return (
                <TouchableOpacity
                  key={h.id}
                  activeOpacity={0.7}
                  onPress={async () => {
                    let updatedDates = h.completedDates ? [...h.completedDates] : [];
                    if (done) {
                      updatedDates = updatedDates.filter(d => d !== todayStr);
                    } else {
                      updatedDates.push(todayStr);
                    }
                    try {
                      await updateDoc(doc(db, 'habits', h.id), { completedDates: updatedDates });
                    } catch (e) {
                      Alert.alert('Erro', 'Não foi possível atualizar o hábito.');
                    }
                  }}
                  onLongPress={() => router.push('/(tabs)/routine')}
                  delayLongPress={600}
                  className="bg-slate-800 rounded-2xl p-4 border border-slate-700"
                  style={{ width: 140 }}
                >
                  <View className="w-9 h-9 rounded-xl items-center justify-center mb-3"
                    style={{ backgroundColor: done ? 'rgba(16,185,129,0.15)' : 'rgba(100,116,139,0.15)' }}>
                    <Feather name={done ? 'check' : 'circle'} size={18} color={done ? '#34d399' : '#64748b'} />
                  </View>
                  <Text className={`font-black text-sm ${done ? 'text-emerald-400' : 'text-white'}`} numberOfLines={2}>{h.title}</Text>
                  <Text className="text-slate-600 text-[10px] font-bold mt-1">{h.time || 'Qualquer hora'}</Text>
                </TouchableOpacity>
              );
            })}
            {todayEvents.map(e => (
              <TouchableOpacity
                key={e.id}
                activeOpacity={0.7}
                onPress={async () => {
                  try {
                    await updateDoc(doc(db, 'events', e.id), { completed: !e.completed });
                  } catch (err) {
                    Alert.alert('Erro', 'Não foi possível atualizar o evento.');
                  }
                }}
                onLongPress={() => router.push('/(tabs)/routine')}
                delayLongPress={600}
                className="bg-slate-800 rounded-2xl p-4 border border-slate-700"
                style={{ width: 140, borderLeftWidth: 3, borderLeftColor: e.color || '#6366f1' }}
              >
                <View className="w-9 h-9 rounded-xl items-center justify-center mb-3"
                  style={{ backgroundColor: 'rgba(99,102,241,0.15)' }}>
                  <Feather name="calendar" size={16} color={e.color || '#818cf8'} />
                </View>
                <Text className={`font-black text-sm ${e.completed ? 'text-slate-500 line-through' : 'text-white'}`} numberOfLines={2}>{e.title}</Text>
                <Text className="text-slate-600 text-[10px] font-bold mt-1">{e.startTime} - {e.endTime}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : (
          <View className="mx-6 bg-slate-800 rounded-2xl p-5 border border-slate-700 items-center">
            <Feather name="coffee" size={22} color="#475569" />
            <Text className="text-slate-500 text-xs font-bold text-center mt-2">Nenhum hábito ou evento hoje</Text>
          </View>
        )}
      </View>

      {/* ── Grid: Goals + Books ── */}
      <View className="flex-row px-6 mt-6" style={{ gap: 10 }}>
        {/* Goals */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => router.push('/(tabs)/goals')}
          className="flex-1 bg-slate-800 rounded-2xl p-4 border border-slate-700"
          style={{ minHeight: 180 }}
        >
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-row items-center">
              <View className="w-8 h-8 rounded-xl items-center justify-center mr-2" style={{ backgroundColor: 'rgba(245,158,11,0.15)' }}>
                <Feather name="target" size={15} color="#fbbf24" />
              </View>
              <Text className="text-white text-sm font-black">Metas</Text>
            </View>
            <Feather name="chevron-right" size={14} color="#475569" />
          </View>

          {pendingGoals.length > 0 ? (
            <View style={{ gap: 8 }}>
              {pendingGoals.map(g => {
                const pct = g.hasProgress && g.progressTotal ? Math.round(((g.progress || 0) / g.progressTotal) * 100) : null;
                return (
                  <View key={g.id}>
                    <View className="flex-row items-center">
                      <View className="w-1.5 h-1.5 rounded-full bg-amber-400 mr-2" />
                      <Text className="text-slate-300 text-[11px] font-bold flex-1" numberOfLines={1}>{g.name || (g as any).title}</Text>
                    </View>
                    {pct !== null && (
                      <View className="mt-1.5 ml-3.5">
                        <View className="h-1 bg-slate-700 rounded-full overflow-hidden">
                          <View className="h-full bg-amber-500 rounded-full" style={{ width: `${pct}%` }} />
                        </View>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          ) : (
            <View className="flex-1 items-center justify-center">
              <Text className="text-slate-600 text-[11px] font-bold text-center">Nenhuma meta pendente</Text>
            </View>
          )}
        </TouchableOpacity>

        {/* Books */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => router.push('/(tabs)/books')}
          className="flex-1 bg-slate-800 rounded-2xl p-4 border border-slate-700"
          style={{ minHeight: 180 }}
        >
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-row items-center">
              <View className="w-8 h-8 rounded-xl items-center justify-center mr-2" style={{ backgroundColor: 'rgba(6,182,212,0.15)' }}>
                <Feather name="book-open" size={15} color="#22d3ee" />
              </View>
              <Text className="text-white text-sm font-black">Lendo</Text>
            </View>
            <Feather name="chevron-right" size={14} color="#475569" />
          </View>

          {readingBooks.length > 0 ? (
            (() => {
              const b = readingBooks[0];
              const p = b.totalPages > 0 ? Math.round((b.currentPage / b.totalPages) * 100) : 0;
              return (
                <View className="flex-1 items-center justify-center">
                  {b.coverUrl ? (
                    <Image source={{ uri: b.coverUrl }} style={{ width: 56, height: 84, borderRadius: 8, marginBottom: 10 }} resizeMode="cover" />
                  ) : (
                    <View className="bg-slate-700 rounded-lg justify-center items-center mb-2.5" style={{ width: 56, height: 84 }}>
                      <Feather name="book" size={20} color="#94a3b8" />
                    </View>
                  )}
                  <Text className="text-white text-[11px] font-black text-center" numberOfLines={2}>{b.title}</Text>
                  <View className="flex-row items-center mt-1.5">
                    <View className="w-12 h-1 bg-slate-700 rounded-full overflow-hidden mr-1.5">
                      <View className="h-full bg-cyan-500 rounded-full" style={{ width: `${p}%` }} />
                    </View>
                    <Text className="text-cyan-400 text-[9px] font-black">{String(p)}%</Text>
                  </View>
                </View>
              );
            })()
          ) : (
            <View className="flex-1 items-center justify-center">
              <Feather name="book-open" size={22} color="#475569" />
              <Text className="text-slate-600 text-[11px] font-bold text-center mt-2">Nenhum livro</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      <View className="h-28" />
    </ScrollView>
  );
}
