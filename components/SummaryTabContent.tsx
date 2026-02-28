import { Feather } from '@expo/vector-icons';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { auth, db } from '../firebaseConfig';

// ─── Types ───
interface Habit {
    id: string;
    title: string;
    userId: string;
    createdAt: string;
    configType: 'daily' | 'specific_days' | 'specific_dates';
    selectedDays: number[];
    selectedDates: string[];
    time?: string;
    completedDates: string[];
    isGoal?: boolean;
    goalValue?: number;
    goalUnit?: string;
    goalProgress?: { [date: string]: number };
    templateId?: string;
}

type RepeatType = 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'yearly' | 'weekdays' | 'custom';

interface AppEvent {
    id: string;
    userId: string;
    title: string;
    description: string;
    isAllDay: boolean;
    date: string;
    startTime: string;
    endTime: string;
    repeat: RepeatType;
    repeatInterval?: number;
    repeatDays?: number[];
    repeatEndDate?: string;
    color: string;
}

// ─── Helpers ───
const MONTHS_PT = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const WEEKDAY_FULL_PT = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function getLocalYYYYMMDD(date: Date) {
    const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return d.toISOString().split('T')[0];
}

function isHabitDay(habit: Habit, dateStr: string): boolean {
    if (dateStr < habit.createdAt.substring(0, 10)) return false;
    if (habit.configType === 'daily') return true;
    if (habit.configType === 'specific_dates') {
        return habit.selectedDates && habit.selectedDates.includes(dateStr);
    }
    if (habit.configType === 'specific_days') {
        const parts = dateStr.split('-');
        const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        return habit.selectedDays && habit.selectedDays.includes(d.getDay());
    }
    return false;
}

function isHabitCompleted(habit: Habit, dateStr: string): boolean {
    // Use completedDates as the single source of truth,
    // matching exactly what the Habits tab shows
    return habit.completedDates?.includes(dateStr) || false;
}

function matchesEventDay(ev: AppEvent, dateStr: string): boolean {
    if (!ev || !ev.date) return false;
    if (!ev.repeat || ev.repeat === 'none') return ev.date === dateStr;
    if (dateStr < ev.date) return false;
    if (ev.repeatEndDate && dateStr > ev.repeatEndDate) return false;

    const dateObj = new Date(dateStr + 'T12:00:00');
    const dayOfWeek = dateObj.getDay();
    const dayOfMonth = dateObj.getDate();
    const month = dateObj.getMonth();
    const evDate = new Date(ev.date + 'T12:00:00');

    if (ev.repeat === 'daily') return true;
    if (ev.repeat === 'weekdays') return dayOfWeek >= 1 && dayOfWeek <= 5;
    if (ev.repeat === 'weekly') return evDate.getDay() === dayOfWeek;
    if (ev.repeat === 'biweekly') {
        if (evDate.getDay() !== dayOfWeek) return false;
        const diffWeeks = Math.round((dateObj.getTime() - evDate.getTime()) / (7 * 24 * 60 * 60 * 1000));
        return diffWeeks % 2 === 0;
    }
    if (ev.repeat === 'monthly') return evDate.getDate() === dayOfMonth;
    if (ev.repeat === 'yearly') return evDate.getDate() === dayOfMonth && evDate.getMonth() === month;
    if (ev.repeat === 'custom') {
        const interval = ev.repeatInterval || 1;
        if (ev.repeatDays && ev.repeatDays.length > 0) {
            if (!ev.repeatDays.includes(dayOfWeek)) return false;
            const diffWeeks = Math.round((dateObj.getTime() - evDate.getTime()) / (7 * 24 * 60 * 60 * 1000));
            return diffWeeks % interval === 0;
        }
        const diffDays = Math.round((dateObj.getTime() - evDate.getTime()) / (24 * 60 * 60 * 1000));
        return diffDays % interval === 0;
    }
    return false;
}

// ─── Fire Emoji SVG-like Component ───
const FireIcon = ({ size = 48, progress = 0, isComplete = false }: { size?: number; progress?: number; isComplete?: boolean }) => {
    const color = isComplete ? '#f59e0b' : '#475569';
    const glowColor = isComplete ? '#fbbf24' : '#64748b';

    return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
            {/* Background glow for complete */}
            {isComplete && (
                <View style={{
                    position: 'absolute', width: size * 1.4, height: size * 1.4,
                    borderRadius: size, backgroundColor: 'rgba(245, 158, 11, 0.15)',
                }} />
            )}
            {/* Fire base (gray) */}
            <View style={{ position: 'absolute', bottom: 0, width: size * 0.7, height: size, overflow: 'hidden' }}>
                <Text style={{ fontSize: size, textAlign: 'center', lineHeight: size * 1.15, opacity: 0.25 }}>
                    {'🔥'}
                </Text>
            </View>
            {/* Fire fill (progress) */}
            <View style={{
                position: 'absolute', bottom: 0,
                width: size * 0.7, height: size * Math.min(1, progress),
                overflow: 'hidden',
            }}>
                <View style={{ position: 'absolute', bottom: 0, width: size * 0.7, height: size }}>
                    <Text style={{ fontSize: size, textAlign: 'center', lineHeight: size * 1.15 }}>
                        {'🔥'}
                    </Text>
                </View>
            </View>
        </View>
    );
};

// ─── Live Clock ───
const LiveClock = () => {
    const [time, setTime] = useState(new Date());

    useEffect(() => {
        const interval = setInterval(() => setTime(new Date()), 1000);
        return () => clearInterval(interval);
    }, []);

    const hours = String(time.getHours()).padStart(2, '0');
    const minutes = String(time.getMinutes()).padStart(2, '0');
    const seconds = String(time.getSeconds()).padStart(2, '0');

    return (
        <View className="flex-row items-baseline">
            <Text className="text-white text-5xl font-black tracking-tight">{hours + ':' + minutes}</Text>
            <Text className="text-indigo-400 text-xl font-black ml-1">{':' + seconds}</Text>
        </View>
    );
};

// ─── Main Component ───
interface SummaryProps {
    onNavigateToAgenda?: (dateStr: string) => void;
}

const SummaryTabContent = ({ onNavigateToAgenda }: SummaryProps) => {
    const [habits, setHabits] = useState<Habit[]>([]);
    const [events, setEvents] = useState<AppEvent[]>([]);
    const [detailEvent, setDetailEvent] = useState<AppEvent | null>(null);
    const todayStr = useMemo(() => getLocalYYYYMMDD(new Date()), []);
    const timelineScrollRef = useRef<ScrollView>(null);

    // Pulse animation for fire
    const pulseAnim = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        const user = auth.currentUser;
        if (!user) return;

        const habitsQ = query(collection(db, 'habits'), where('userId', '==', user.uid));
        const eventsQ = query(collection(db, 'agenda'), where('userId', '==', user.uid));

        const unsub1 = onSnapshot(habitsQ, (snap) => {
            const h: Habit[] = [];
            snap.forEach(d => h.push({ id: d.id, ...d.data() } as Habit));
            setHabits(h);
        });

        const unsub2 = onSnapshot(eventsQ, (snap) => {
            const e: AppEvent[] = [];
            snap.forEach(d => e.push({ id: d.id, ...d.data() } as AppEvent));
            setEvents(e);
        });

        return () => { unsub1(); unsub2(); };
    }, []);

    // Auto-scroll timeline to current hour
    useEffect(() => {
        const now = new Date();
        const scrollToY = Math.max(0, (now.getHours() - 1) * 56);
        setTimeout(() => {
            timelineScrollRef.current?.scrollTo({ y: scrollToY, animated: true });
        }, 500);
    }, []);

    // ─── Supreme Streak Calculation ───
    const todayHabits = useMemo(() => habits.filter(h => isHabitDay(h, todayStr)), [habits, todayStr]);
    const completedToday = useMemo(() => todayHabits.filter(h => isHabitCompleted(h, todayStr)).length, [todayHabits, todayStr]);
    const totalToday = todayHabits.length;
    const todayProgress = totalToday > 0 ? completedToday / totalToday : 0;
    const allCompletedToday = totalToday > 0 && completedToday >= totalToday;

    // Calculate supreme streak (consecutive days with ALL habits completed)
    const { currentStreak, bestStreak } = useMemo(() => {
        let streak = 0;
        let best = 0;
        const today = new Date();

        // Always start counting from YESTERDAY backwards
        let checkDate = new Date(today);
        checkDate.setDate(checkDate.getDate() - 1);

        let consecutiveEmpty = 0;
        for (let i = 0; i < 365; i++) {
            const dStr = getLocalYYYYMMDD(checkDate);
            const dayHabits = habits.filter(h => isHabitDay(h, dStr));

            if (dayHabits.length === 0) {
                consecutiveEmpty++;
                if (consecutiveEmpty > 7) break;
                checkDate.setDate(checkDate.getDate() - 1);
                continue;
            }

            consecutiveEmpty = 0;
            const allDone = dayHabits.every(h => isHabitCompleted(h, dStr));

            if (allDone) {
                streak++;
            } else {
                break;
            }
            checkDate.setDate(checkDate.getDate() - 1);
        }

        // Add today only if ALL habits are completed today
        if (allCompletedToday) {
            streak++;
        }

        // Calculate best streak (scan all time)
        let tempStreak = 0;
        let scanDate = new Date(today);
        let scanEmpty = 0;
        for (let i = 0; i < 365; i++) {
            const dStr = getLocalYYYYMMDD(scanDate);
            const dayHabits2 = habits.filter(h => isHabitDay(h, dStr));

            if (dayHabits2.length === 0) {
                scanEmpty++;
                if (scanEmpty > 7) {
                    best = Math.max(best, tempStreak);
                    tempStreak = 0;
                    scanEmpty = 0;
                }
                scanDate.setDate(scanDate.getDate() - 1);
                continue;
            }

            scanEmpty = 0;
            const allDone2 = dayHabits2.every(h => isHabitCompleted(h, dStr));
            if (allDone2) {
                tempStreak++;
                best = Math.max(best, tempStreak);
            } else {
                tempStreak = 0;
            }
            scanDate.setDate(scanDate.getDate() - 1);
        }

        best = Math.max(best, streak);
        return { currentStreak: streak, bestStreak: best };
    }, [habits, todayStr, allCompletedToday]);

    // Pulse animation when fire is complete
    useEffect(() => {
        if (allCompletedToday) {
            Animated.loop(
                Animated.sequence([
                    Animated.timing(pulseAnim, { toValue: 1.1, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
                    Animated.timing(pulseAnim, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
                ])
            ).start();
        } else {
            pulseAnim.setValue(1);
        }
    }, [allCompletedToday]);

    // ─── Events for days ───
    const getEventsForDay = useCallback((dateStr: string) => {
        return events.filter(ev => matchesEventDay(ev, dateStr)).sort((a, b) => {
            if (a.isAllDay) return -1;
            if (b.isAllDay) return 1;
            return (a.startTime || '').localeCompare(b.startTime || '');
        });
    }, [events]);

    const todayEvents = useMemo(() => getEventsForDay(todayStr), [getEventsForDay, todayStr]);
    const todayTimedEvents = todayEvents.filter(e => !e.isAllDay && e.startTime && e.endTime);
    const todayAllDayEvents = todayEvents.filter(e => e.isAllDay);

    // Next 5 days
    const upcomingDays = useMemo(() => {
        const days: { date: string; events: AppEvent[] }[] = [];
        const today = new Date();
        for (let i = 1; i <= 5; i++) {
            const d = new Date(today);
            d.setDate(today.getDate() + i);
            const dateStr = getLocalYYYYMMDD(d);
            days.push({ date: dateStr, events: getEventsForDay(dateStr) });
        }
        return days;
    }, [getEventsForDay, todayStr]);

    // ─── Date info ───
    const now = new Date();
    const dayNum = now.getDate();
    const monthName = MONTHS_PT[now.getMonth()];
    const yearNum = now.getFullYear();
    const weekday = WEEKDAY_FULL_PT[now.getDay()];

    return (
        <ScrollView className="flex-1 bg-slate-900" showsVerticalScrollIndicator={false}>
            {/* ═══ Date & Clock Header ═══ */}
            <View className="px-6 pt-2 pb-4">
                <Text className="text-slate-400 font-bold text-sm uppercase tracking-widest">{weekday}</Text>
                <Text className="text-white text-3xl font-black mt-1">
                    {String(dayNum) + ' de ' + monthName + ', ' + String(yearNum)}
                </Text>
                <View className="mt-2">
                    <LiveClock />
                </View>
            </View>

            {/* ═══ Supreme Fire Streak Card ═══ */}
            <View className="mx-5 mb-5 bg-slate-800 rounded-3xl p-5 border border-slate-700" style={{ shadowColor: allCompletedToday ? '#f59e0b' : '#000', shadowOffset: { width: 0, height: 6 }, shadowOpacity: allCompletedToday ? 0.3 : 0.15, shadowRadius: 12, elevation: 8 }}>
                <View className="flex-row items-center">
                    {/* Fire with progress */}
                    <Animated.View style={{ transform: [{ scale: pulseAnim }], marginRight: 16 }}>
                        <FireIcon size={56} progress={todayProgress} isComplete={allCompletedToday} />
                    </Animated.View>

                    {/* Streak info */}
                    <View className="flex-1">
                        <View className="flex-row items-baseline">
                            <Text className={`text-4xl font-black ${allCompletedToday ? 'text-amber-400' : 'text-white'}`}>
                                {String(currentStreak)}
                            </Text>
                            {allCompletedToday && (
                                <Text className="text-amber-500 text-sm font-black ml-1.5">{'🔥'}</Text>
                            )}
                        </View>
                        <Text className="text-slate-400 font-bold text-xs uppercase tracking-wider mt-0.5">
                            {currentStreak === 1 ? 'dia supremo' : 'dias supremos'}
                        </Text>

                        {/* Progress bar */}
                        <View className="mt-3 h-2 bg-slate-700 rounded-full overflow-hidden">
                            <View
                                className={`h-full rounded-full ${allCompletedToday ? 'bg-amber-400' : 'bg-indigo-500'}`}
                                style={{ width: `${todayProgress * 100}%` }}
                            />
                        </View>
                        <Text className="text-slate-500 text-[10px] font-bold mt-1.5">
                            {String(completedToday) + '/' + String(totalToday) + ' hábitos hoje'}
                        </Text>
                    </View>
                </View>

                {/* Best streak */}
                <View className="flex-row items-center mt-4 pt-3 border-t border-slate-700">
                    <Feather name="award" size={14} color="#f59e0b" />
                    <Text className="text-slate-400 text-xs font-bold ml-2">
                        {'Recorde: '}
                    </Text>
                    <Text className="text-amber-400 text-xs font-black">
                        {String(bestStreak) + (bestStreak === 1 ? ' dia' : ' dias')}
                    </Text>
                </View>
            </View>

            {/* ═══ Today's Timeline ═══ */}
            <View className="mx-5 mb-5">
                <Text className="text-white font-black text-base mb-3">
                    {'Agenda de Hoje'}
                </Text>

                {todayEvents.length === 0 ? (
                    <View className="bg-slate-800 rounded-2xl p-5 items-center border border-slate-700">
                        <Feather name="calendar" size={28} color="#334155" />
                        <Text className="text-slate-500 font-bold text-sm mt-2">Nenhum evento hoje</Text>
                    </View>
                ) : (
                    <View className="bg-slate-800 rounded-2xl overflow-hidden border border-slate-700">
                        {/* All day events */}
                        {todayAllDayEvents.length > 0 && (
                            <View className="p-3 border-b border-slate-700" style={{ gap: 4 }}>
                                {todayAllDayEvents.map(ev => (
                                    <TouchableOpacity key={ev.id} onPress={() => setDetailEvent(ev)} activeOpacity={0.7}
                                        className="rounded-lg px-3 py-2" style={{ backgroundColor: ev.color || '#3b82f6' }}>
                                        <Text className="text-white font-bold text-sm">{ev.title}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        )}

                        {/* Timed events mini-timeline */}
                        <ScrollView
                            ref={timelineScrollRef}
                            style={{ maxHeight: 300 }}
                            showsVerticalScrollIndicator={false}
                            nestedScrollEnabled={true}
                        >
                            <View className="relative" style={{ height: 1344 }}>
                                {/* Grid lines - 24h * 56px */}
                                {Array.from({ length: 24 }).map((_, h) => (
                                    <View key={h} className="absolute w-full flex-row" style={{ top: h * 56, height: 56 }}>
                                        <View className="w-12 items-center pt-1.5">
                                            <Text className="text-slate-600 font-bold text-[9px]">{`${String(h).padStart(2, '0')}:00`}</Text>
                                        </View>
                                        <View className="flex-1 border-t border-slate-700/50" />
                                    </View>
                                ))}

                                {/* Events */}
                                {todayTimedEvents.map(ev => {
                                    const sP = (ev.startTime || '00:00').split(':');
                                    const eP = (ev.endTime || '01:00').split(':');
                                    const sH = parseInt(sP[0]) || 0;
                                    const sM = parseInt(sP[1]) || 0;
                                    const eH = parseInt(eP[0]) || 0;
                                    const eM = parseInt(eP[1]) || 0;

                                    const top = (sH * 56) + (sM / 60 * 56);
                                    const sTot = sH * 60 + sM;
                                    let eTot = eH * 60 + eM;
                                    if (eTot <= sTot) eTot = sTot + 60;
                                    const height = ((eTot - sTot) / 60) * 56;

                                    return (
                                        <TouchableOpacity
                                            key={ev.id}
                                            activeOpacity={0.7}
                                            onPress={() => setDetailEvent(ev)}
                                            className="absolute left-12 right-2 rounded-lg px-2.5 py-1 border"
                                            style={{
                                                top: isNaN(top) ? 0 : top,
                                                height: isNaN(height) || height < 22 ? 22 : height,
                                                backgroundColor: ev.color || '#3b82f6',
                                                zIndex: 10, opacity: 0.9,
                                                borderColor: 'rgba(0,0,0,0.1)'
                                            }}
                                        >
                                            <Text className="text-white font-bold text-xs" numberOfLines={1}>{ev.title}</Text>
                                            {(isNaN(height) ? 0 : height) >= 36 && (
                                                <Text className="text-white text-[9px] font-medium" style={{ opacity: 0.75 }} numberOfLines={1}>
                                                    {ev.startTime + ' - ' + ev.endTime}
                                                </Text>
                                            )}
                                        </TouchableOpacity>
                                    );
                                })}

                                {/* Current time indicator */}
                                {(() => {
                                    const n = new Date();
                                    const cTop = (n.getHours() * 56) + (n.getMinutes() / 60 * 56);
                                    return (
                                        <View className="absolute left-12 right-0 z-20 flex-row" style={{ top: cTop, borderTopWidth: 2, borderColor: '#ef4444' }}>
                                            <View className="w-2.5 h-2.5 rounded-full bg-red-500 absolute -left-1.5 -top-1.5" />
                                        </View>
                                    );
                                })()}
                            </View>
                        </ScrollView>
                    </View>
                )}
            </View>

            {/* ═══ Next 5 Days ═══ */}
            <View className="mx-5 mb-6">
                <Text className="text-white font-black text-base mb-3">
                    {'Próximos Dias'}
                </Text>

                {upcomingDays.map(({ date, events: dayEvts }) => {
                    const d = new Date(date + 'T12:00:00');
                    const dayNum2 = d.getDate();
                    const monthShort = MONTHS_PT[d.getMonth()].substring(0, 3);
                    const wdShort = WEEKDAY_SHORT[d.getDay()];

                    // Check if tomorrow
                    const tmrw = new Date();
                    tmrw.setDate(tmrw.getDate() + 1);
                    const isTomorrow = date === getLocalYYYYMMDD(tmrw);

                    return (
                        <TouchableOpacity
                            key={date}
                            activeOpacity={0.7}
                            onPress={() => onNavigateToAgenda?.(date)}
                            className="bg-slate-800 rounded-2xl mb-2 border border-slate-700 overflow-hidden"
                        >
                            <View className="flex-row items-center p-3">
                                {/* Day circle */}
                                <View className={`w-12 h-12 rounded-xl items-center justify-center mr-3 ${isTomorrow ? 'bg-indigo-600' : 'bg-slate-700'}`}>
                                    <Text className="text-white font-black text-lg">{String(dayNum2)}</Text>
                                    <Text className="text-slate-300 text-[8px] font-bold uppercase" style={{ marginTop: -2 }}>{wdShort}</Text>
                                </View>

                                <View className="flex-1">
                                    {isTomorrow && (
                                        <Text className="text-indigo-400 text-[10px] font-black uppercase mb-0.5">{'Amanhã'}</Text>
                                    )}
                                    {dayEvts.length === 0 ? (
                                        <Text className="text-slate-500 text-xs font-semibold">Sem eventos</Text>
                                    ) : (
                                        <View style={{ gap: 3 }}>
                                            {dayEvts.slice(0, 3).map(ev => (
                                                <View key={ev.id} className="flex-row items-center">
                                                    <View className="w-2 h-2 rounded-full mr-2" style={{ backgroundColor: ev.color || '#3b82f6' }} />
                                                    <Text className="text-slate-300 text-xs font-semibold flex-1 mr-2" numberOfLines={1}>{ev.title}</Text>
                                                    <Text className="text-slate-500 text-[10px] font-bold">
                                                        {ev.isAllDay ? 'Dia todo' : (ev.startTime || '')}
                                                    </Text>
                                                </View>
                                            ))}
                                            {dayEvts.length > 3 && (
                                                <Text className="text-indigo-400 text-[10px] font-bold ml-4">
                                                    {'+' + String(dayEvts.length - 3) + ' mais'}
                                                </Text>
                                            )}
                                        </View>
                                    )}
                                </View>

                                <Feather name="chevron-right" size={16} color="#475569" />
                            </View>
                        </TouchableOpacity>
                    );
                })}
            </View>

            {/* Bottom space */}
            <View className="h-24" />

            {/* ═══ Event Detail Modal ═══ */}
            <Modal visible={!!detailEvent} animationType="slide" transparent={true}>
                <View className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0,0,0,0.7)' }}>
                    <View className="bg-slate-800 rounded-t-3xl pt-5 px-5 pb-10 border-t border-slate-700">
                        {detailEvent && (
                            <View>
                                <View className="flex-row justify-between items-center mb-5">
                                    <View className="flex-row items-center flex-1">
                                        <View className="w-1.5 h-10 rounded-full mr-3" style={{ backgroundColor: detailEvent.color || '#3b82f6' }} />
                                        <Text className="text-white text-xl font-black flex-1" numberOfLines={2}>{detailEvent.title}</Text>
                                    </View>
                                    <TouchableOpacity onPress={() => setDetailEvent(null)} className="p-2 bg-slate-700 rounded-full ml-3">
                                        <Feather name="x" size={20} color="#94a3b8" />
                                    </TouchableOpacity>
                                </View>

                                {detailEvent.description ? (
                                    <Text className="text-slate-400 text-sm mb-4 leading-relaxed">{detailEvent.description}</Text>
                                ) : null}

                                <View style={{ gap: 12 }}>
                                    <View className="flex-row items-center">
                                        <View className="w-10 h-10 bg-slate-700 rounded-xl items-center justify-center mr-3">
                                            <Feather name="calendar" size={18} color="#6366f1" />
                                        </View>
                                        <View>
                                            <Text className="text-slate-500 text-[10px] font-bold uppercase">{'Data'}</Text>
                                            <Text className="text-white font-bold">
                                                {(() => {
                                                    const p = detailEvent.date.split('-');
                                                    const dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
                                                    return String(dt.getDate()) + ' de ' + MONTHS_PT[dt.getMonth()] + ' de ' + String(dt.getFullYear());
                                                })()}
                                            </Text>
                                        </View>
                                    </View>

                                    <View className="flex-row items-center">
                                        <View className="w-10 h-10 bg-slate-700 rounded-xl items-center justify-center mr-3">
                                            <Feather name="clock" size={18} color="#6366f1" />
                                        </View>
                                        <View>
                                            <Text className="text-slate-500 text-[10px] font-bold uppercase">{'Horário'}</Text>
                                            <Text className="text-white font-bold">
                                                {detailEvent.isAllDay ? 'Dia inteiro' : (detailEvent.startTime + ' - ' + detailEvent.endTime)}
                                            </Text>
                                        </View>
                                    </View>

                                    {detailEvent.repeat && detailEvent.repeat !== 'none' && (
                                        <View className="flex-row items-center">
                                            <View className="w-10 h-10 bg-slate-700 rounded-xl items-center justify-center mr-3">
                                                <Feather name="repeat" size={18} color="#6366f1" />
                                            </View>
                                            <View>
                                                <Text className="text-slate-500 text-[10px] font-bold uppercase">{'Repetição'}</Text>
                                                <Text className="text-white font-bold">
                                                    {detailEvent.repeat === 'daily' ? 'Diário' : detailEvent.repeat === 'weekly' ? 'Semanal' : detailEvent.repeat === 'biweekly' ? 'Quinzenal' : detailEvent.repeat === 'monthly' ? 'Mensal' : detailEvent.repeat === 'yearly' ? 'Anual' : detailEvent.repeat === 'weekdays' ? 'Dias úteis' : 'Personalizado'}
                                                </Text>
                                            </View>
                                        </View>
                                    )}
                                </View>
                            </View>
                        )}
                    </View>
                </View>
            </Modal>
        </ScrollView>
    );
};

export default SummaryTabContent;
