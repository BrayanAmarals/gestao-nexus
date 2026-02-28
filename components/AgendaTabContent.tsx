import { Feather } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { addDoc, collection, deleteDoc, doc, onSnapshot, query, where } from 'firebase/firestore';
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Alert, Dimensions, KeyboardAvoidingView, Modal, Platform, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { auth, db } from '../firebaseConfig';

const MONTHS_PT = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];
const MONTHS_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const WEEKDAYS_SHORT = ['DOM.', 'SEG.', 'TER.', 'QUA.', 'QUI.', 'SEX.', 'SÁB.'];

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

const WEEKDAY_LABELS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const WEEKDAY_FULL = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

const getRepeatLabel = (ev: AppEvent): string => {
    if (!ev.repeat || ev.repeat === 'none') return 'Não repete';
    if (ev.repeat === 'daily') return 'Todos os dias';
    if (ev.repeat === 'weekdays') return 'Dias úteis (Seg-Sex)';
    if (ev.repeat === 'biweekly') {
        const d = new Date(ev.date + 'T12:00:00');
        return 'A cada 2 semanas (' + WEEKDAY_FULL[d.getDay()] + ')';
    }
    if (ev.repeat === 'weekly') {
        const d = new Date(ev.date + 'T12:00:00');
        return 'Toda semana (' + WEEKDAY_FULL[d.getDay()] + ')';
    }
    if (ev.repeat === 'monthly') {
        const d = new Date(ev.date + 'T12:00:00');
        return 'Todo mês (dia ' + String(d.getDate()) + ')';
    }
    if (ev.repeat === 'yearly') {
        const d = new Date(ev.date + 'T12:00:00');
        return 'Todo ano (' + String(d.getDate()) + '/' + String(d.getMonth() + 1).padStart(2, '0') + ')';
    }
    if (ev.repeat === 'custom') {
        const interval = ev.repeatInterval || 1;
        if (ev.repeatDays && ev.repeatDays.length > 0 && ev.repeatDays.length < 7) {
            const dayNames = ev.repeatDays.map(d => WEEKDAY_FULL[d]).join(', ');
            return 'A cada ' + String(interval) + ' sem. (' + dayNames + ')';
        }
        return 'A cada ' + String(interval) + ' dia(s)';
    }
    return 'Repete';
};

const EVENT_COLORS = ['#3b82f6', '#f43f5e', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4'];

const AgendaScreen = forwardRef(({ initialDate }: { initialDate?: string | null }, ref: any) => {
    useImperativeHandle(ref, () => ({
        openAddEvent: () => setModalVisible(true),
    }));
    const [events, setEvents] = useState<AppEvent[]>([]);
    const [currentMonth, setCurrentMonth] = useState(new Date().getMonth());
    const [currentYear, setCurrentYear] = useState(new Date().getFullYear());
    const [selectedDate, setSelectedDate] = useState<string | null>(null);
    const [modalVisible, setModalVisible] = useState(false);
    const [showTimeline, setShowTimeline] = useState(false);
    const [detailEvent, setDetailEvent] = useState<AppEvent | null>(null);

    // Handle initialDate from parent
    useEffect(() => {
        if (initialDate) {
            const parts = initialDate.split('-');
            setCurrentMonth(parseInt(parts[1]) - 1);
            setCurrentYear(parseInt(parts[0]));
            setSelectedDate(initialDate);
            setShowTimeline(true);
        }
    }, [initialDate]);

    // Form States
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [isAllDay, setIsAllDay] = useState(false);
    const [startDate, setStartDate] = useState(new Date());
    const [startTime, setStartTime] = useState(new Date());
    const [endTime, setEndTime] = useState(new Date(new Date().setHours(new Date().getHours() + 1)));
    const [repeat, setRepeat] = useState<RepeatType>('none');
    const [repeatInterval, setRepeatInterval] = useState(1);
    const [repeatDays, setRepeatDays] = useState<number[]>([]);
    const [repeatEndDate, setRepeatEndDate] = useState<Date | null>(null);
    const [showRepeatModal, setShowRepeatModal] = useState(false);
    const [showRepeatEndPicker, setShowRepeatEndPicker] = useState(false);
    const [selectedColor, setSelectedColor] = useState(EVENT_COLORS[0]);

    const [showDatePicker, setShowDatePicker] = useState(false);
    const [showStartTimePicker, setShowStartTimePicker] = useState(false);
    const [showEndTimePicker, setShowEndTimePicker] = useState(false);

    const timelineScrollRef = useRef<ScrollView>(null);
    const screenWidth = Dimensions.get('window').width;
    const cellWidth = (screenWidth - 2) / 7;

    useEffect(() => {
        const user = auth.currentUser;
        if (!user) return;

        const q = query(collection(db, 'agenda'), where('userId', '==', user.uid));
        const unsubscribe = onSnapshot(q, (snapshot) => {
            const evts: AppEvent[] = [];
            snapshot.forEach((docSnap) => {
                evts.push({ id: docSnap.id, ...docSnap.data() } as AppEvent);
            });
            setEvents(evts);
        });

        return () => unsubscribe();
    }, []);

    // Auto-scroll to current hour when timeline opens
    useEffect(() => {
        if (showTimeline) {
            const now = new Date();
            const scrollToY = Math.max(0, (now.getHours() - 1) * 64);
            setTimeout(() => {
                timelineScrollRef.current?.scrollTo({ y: scrollToY, animated: true });
            }, 350);
        }
    }, [showTimeline, selectedDate]);

    const getEventsForDay = useCallback((dateStr: string) => {
        const dateObj = new Date(dateStr + 'T12:00:00');
        const dayOfWeek = dateObj.getDay();
        const dayOfMonth = dateObj.getDate();
        const month = dateObj.getMonth();

        return events.filter(ev => {
            if (!ev || !ev.date) return false;
            if (!ev.repeat || ev.repeat === 'none') {
                return ev.date === dateStr;
            }
            if (dateStr < ev.date) return false;

            // Check end date
            if (ev.repeatEndDate && dateStr > ev.repeatEndDate) return false;

            const evDate = new Date(ev.date + 'T12:00:00');

            if (ev.repeat === 'daily') return true;

            if (ev.repeat === 'weekdays') {
                return dayOfWeek >= 1 && dayOfWeek <= 5;
            }

            if (ev.repeat === 'weekly') {
                return evDate.getDay() === dayOfWeek;
            }

            if (ev.repeat === 'biweekly') {
                if (evDate.getDay() !== dayOfWeek) return false;
                const diffTime = dateObj.getTime() - evDate.getTime();
                const diffWeeks = Math.round(diffTime / (7 * 24 * 60 * 60 * 1000));
                return diffWeeks % 2 === 0;
            }

            if (ev.repeat === 'monthly') {
                return evDate.getDate() === dayOfMonth;
            }

            if (ev.repeat === 'yearly') {
                return evDate.getDate() === dayOfMonth && evDate.getMonth() === month;
            }

            if (ev.repeat === 'custom') {
                const interval = ev.repeatInterval || 1;
                if (ev.repeatDays && ev.repeatDays.length > 0) {
                    if (!ev.repeatDays.includes(dayOfWeek)) return false;
                    const diffTime = dateObj.getTime() - evDate.getTime();
                    const diffWeeks = Math.round(diffTime / (7 * 24 * 60 * 60 * 1000));
                    return diffWeeks % interval === 0;
                } else {
                    const diffTime = dateObj.getTime() - evDate.getTime();
                    const diffDays = Math.round(diffTime / (24 * 60 * 60 * 1000));
                    return diffDays % interval === 0;
                }
            }

            return false;
        }).sort((a, b) => {
            if (a.isAllDay) return -1;
            if (b.isAllDay) return 1;
            return (a.startTime || '').localeCompare(b.startTime || '');
        });
    }, [events]);

    const handleSaveEvent = async () => {
        const user = auth.currentUser;
        if (!user || !title.trim()) return;
        try {
            const fmtTime = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
            const fmtDate = (d: Date) => d.toISOString().split('T')[0];
            const eventData: any = {
                userId: user.uid, title, description, isAllDay,
                date: fmtDate(startDate), startTime: fmtTime(startTime),
                endTime: fmtTime(endTime), repeat, color: selectedColor,
                createdAt: new Date().toISOString()
            };
            if (repeat === 'custom') {
                eventData.repeatInterval = repeatInterval;
                if (repeatDays.length > 0) eventData.repeatDays = repeatDays;
            }
            if (repeatEndDate) eventData.repeatEndDate = fmtDate(repeatEndDate);
            await addDoc(collection(db, 'agenda'), eventData);
            closeModal();
        } catch (error) {
            console.error('Erro ao salvar evento:', error);
        }
    };

    const handleDeleteEvent = async (id: string) => {
        try { await deleteDoc(doc(db, 'agenda', id)); } catch (e) { console.error('Erro:', e); }
    };

    const closeModal = () => {
        setModalVisible(false);
        setTitle(''); setDescription(''); setIsAllDay(false);
        setRepeat('none'); setSelectedColor(EVENT_COLORS[0]);
        setRepeatInterval(1); setRepeatDays([]); setRepeatEndDate(null);
        setShowRepeatModal(false);
    };

    const toggleRepeatDay = (day: number) => {
        setRepeatDays(prev => prev.includes(day) ? prev.filter(d => d !== day) : [...prev, day].sort());
    };

    const handleDayPress = (dateStr: string) => {
        if (selectedDate === dateStr && showTimeline) {
            setShowTimeline(false);
            setSelectedDate(null);
        } else {
            setSelectedDate(dateStr);
            setShowTimeline(true);
            const d = new Date(dateStr + 'T12:00:00');
            setStartDate(d);
        }
    };

    const goToPrevMonth = () => {
        if (currentMonth === 0) { setCurrentMonth(11); setCurrentYear(currentYear - 1); }
        else { setCurrentMonth(currentMonth - 1); }
    };

    const goToNextMonth = () => {
        if (currentMonth === 11) { setCurrentMonth(0); setCurrentYear(currentYear + 1); }
        else { setCurrentMonth(currentMonth + 1); }
    };

    const goToToday = () => {
        const now = new Date();
        setCurrentMonth(now.getMonth());
        setCurrentYear(now.getFullYear());
    };

    // Build calendar grid
    const buildCalendarGrid = () => {
        const firstDay = new Date(currentYear, currentMonth, 1).getDay();
        const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
        const daysInPrevMonth = new Date(currentYear, currentMonth, 0).getDate();

        const grid: { day: number; dateStr: string; isCurrentMonth: boolean }[] = [];

        // Previous month days
        for (let i = firstDay - 1; i >= 0; i--) {
            const d = daysInPrevMonth - i;
            const m = currentMonth === 0 ? 11 : currentMonth - 1;
            const y = currentMonth === 0 ? currentYear - 1 : currentYear;
            grid.push({
                day: d,
                dateStr: `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
                isCurrentMonth: false
            });
        }

        // Current month days
        for (let d = 1; d <= daysInMonth; d++) {
            grid.push({
                day: d,
                dateStr: `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
                isCurrentMonth: true
            });
        }

        // Next month days (fill rest of grid)
        const remaining = 7 - (grid.length % 7);
        if (remaining < 7) {
            for (let d = 1; d <= remaining; d++) {
                const m = currentMonth === 11 ? 0 : currentMonth + 1;
                const y = currentMonth === 11 ? currentYear + 1 : currentYear;
                grid.push({
                    day: d,
                    dateStr: `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
                    isCurrentMonth: false
                });
            }
        }

        return grid;
    };

    const calendarGrid = buildCalendarGrid();
    const weeks: typeof calendarGrid[] = [];
    for (let i = 0; i < calendarGrid.length; i += 7) {
        weeks.push(calendarGrid.slice(i, i + 7));
    }

    const todayStr = new Date().toISOString().split('T')[0];

    // Selected day events
    const dayEvents = selectedDate ? getEventsForDay(selectedDate) : [];
    const allDayEvents = dayEvents.filter(e => e.isAllDay);
    const timedEvents = dayEvents.filter(e => !e.isAllDay && e.startTime && e.endTime);

    return (
        <View className="flex-1 bg-slate-900">
            {/* Header */}
            <View className="px-4 pb-3 flex-row justify-between items-center">
                <View className="flex-row items-center">
                    <TouchableOpacity onPress={goToPrevMonth} className="p-2">
                        <Feather name="chevron-left" size={22} color="#6366f1" />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={goToToday} className="mx-1">
                        <Text className="text-white font-black text-lg">
                            {MONTHS_PT[currentMonth] + ' ' + String(currentYear)}
                        </Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={goToNextMonth} className="p-2">
                        <Feather name="chevron-right" size={22} color="#6366f1" />
                    </TouchableOpacity>
                </View>

            </View>

            <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
                {/* Weekday Headers */}
                <View className="flex-row" style={{ borderBottomWidth: 1, borderColor: '#1e293b' }}>
                    {WEEKDAYS_SHORT.map((wd, i) => (
                        <View key={i} style={{ width: cellWidth }} className="py-2 items-center">
                            <Text className="text-slate-500 font-bold text-[10px]">{wd}</Text>
                        </View>
                    ))}
                </View>

                {/* Calendar Grid */}
                {weeks.map((week, weekIdx) => (
                    <View key={weekIdx} className="flex-row" style={{ borderBottomWidth: 1, borderColor: '#1e293b', minHeight: 80 }}>
                        {week.map((cell, dayIdx) => {
                            const cellEvents = getEventsForDay(cell.dateStr);
                            const isToday = cell.dateStr === todayStr;
                            const isSelected = cell.dateStr === selectedDate;

                            return (
                                <TouchableOpacity
                                    key={dayIdx}
                                    onPress={() => handleDayPress(cell.dateStr)}
                                    activeOpacity={0.6}
                                    style={{
                                        width: cellWidth,
                                        minHeight: 80,
                                        borderRightWidth: dayIdx < 6 ? 1 : 0,
                                        borderColor: '#1e293b',
                                        backgroundColor: isSelected ? '#1e293b' : 'transparent',
                                        paddingHorizontal: 2,
                                        paddingTop: 4,
                                        paddingBottom: 2,
                                    }}
                                >
                                    {/* Day number */}
                                    <View className="items-center mb-1">
                                        {isToday ? (
                                            <View className="w-7 h-7 rounded-full bg-indigo-500 items-center justify-center">
                                                <Text className="text-white font-black text-xs">{String(cell.day)}</Text>
                                            </View>
                                        ) : (
                                            <Text className={`font-bold text-xs ${cell.isCurrentMonth ? 'text-slate-300' : 'text-slate-600'}`}>
                                                {String(cell.day)}
                                            </Text>
                                        )}
                                    </View>

                                    {/* Mini event bars inside cell */}
                                    {cellEvents.slice(0, 3).map((ev) => (
                                        <View
                                            key={ev.id}
                                            className="rounded-sm mb-0.5 px-1"
                                            style={{ backgroundColor: ev.color || '#3b82f6', paddingVertical: 1 }}
                                        >
                                            <Text className="text-white text-[8px] font-bold" numberOfLines={1}>
                                                {ev.isAllDay ? ev.title : (ev.startTime ? ev.startTime + ' ' + ev.title : ev.title)}
                                            </Text>
                                        </View>
                                    ))}
                                    {cellEvents.length > 3 && (
                                        <Text className="text-indigo-400 text-[8px] font-bold text-center">
                                            {'+' + String(cellEvents.length - 3)}
                                        </Text>
                                    )}
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                ))}

                {/* Timeline Section (appears when a day is selected) */}
                {showTimeline && selectedDate && (
                    <View>
                        {/* Day Title & close */}
                        <View className="bg-slate-800 px-4 py-3 flex-row justify-between items-center" style={{ borderTopWidth: 2, borderColor: '#6366f1' }}>
                            <View className="flex-1">
                                <Text className="text-white font-black text-base">
                                    {(() => {
                                        const d = new Date(selectedDate + 'T12:00:00');
                                        return MONTHS_PT[d.getMonth()] + ' ' + String(d.getDate()) + ', ' + String(d.getFullYear());
                                    })()}
                                </Text>
                                <Text className="text-slate-400 text-xs font-semibold mt-0.5">
                                    {String(dayEvents.length) + (dayEvents.length === 1 ? ' evento' : ' eventos')}
                                </Text>
                            </View>
                            <TouchableOpacity
                                onPress={() => { setShowTimeline(false); setSelectedDate(null); }}
                                className="p-2 bg-slate-700 rounded-full"
                            >
                                <Feather name="x" size={16} color="#94a3b8" />
                            </TouchableOpacity>
                        </View>

                        {/* All Day Events */}
                        {allDayEvents.length > 0 && (
                            <View className="border-b border-slate-800 p-2 pl-16 relative" style={{ gap: 4 }}>
                                <View className="absolute left-2 top-3 w-12 items-center">
                                    <Text className="text-[10px] text-slate-500 font-bold uppercase">Dia Todo</Text>
                                </View>
                                {allDayEvents.map(ev => (
                                    <TouchableOpacity
                                        key={ev.id}
                                        onPress={() => setDetailEvent(ev)}
                                        onLongPress={() => handleDeleteEvent(ev.id)}
                                        className="rounded-md px-3 py-2 w-full"
                                        style={{ backgroundColor: ev.color }}
                                    >
                                        <Text className="text-white font-bold text-sm">{ev.title}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        )}

                        {/* Hourly Timeline */}
                        <ScrollView
                            ref={timelineScrollRef}
                            style={{ maxHeight: 400 }}
                            showsVerticalScrollIndicator={false}
                            nestedScrollEnabled={true}
                        >
                            <View className="relative" style={{ height: 1536 }}>
                                {/* Grid lines */}
                                {Array.from({ length: 24 }).map((_, h) => (
                                    <View key={h} className="absolute w-full flex-row" style={{ top: h * 64, height: 64 }}>
                                        <View className="w-14 items-center pt-2">
                                            <Text className="text-slate-500 font-bold text-[10px]">{`${String(h).padStart(2, '0')}:00`}</Text>
                                        </View>
                                        <View className="flex-1 border-t border-slate-800" />
                                    </View>
                                ))}

                                {/* Events */}
                                {timedEvents.map(ev => {
                                    const sP = (ev.startTime || '00:00').split(':');
                                    const eP = (ev.endTime || '01:00').split(':');
                                    const sH = parseInt(sP[0]) || 0;
                                    const sM = parseInt(sP[1]) || 0;
                                    const eH = parseInt(eP[0]) || 0;
                                    const eM = parseInt(eP[1]) || 0;

                                    const top = (sH * 64) + (sM / 60 * 64);
                                    const sTot = sH * 60 + sM;
                                    let eTot = eH * 60 + eM;
                                    if (eTot <= sTot) eTot = sTot + 60;
                                    const height = ((eTot - sTot) / 60) * 64;

                                    return (
                                        <TouchableOpacity
                                            key={ev.id}
                                            onPress={() => setDetailEvent(ev)}
                                            onLongPress={() => handleDeleteEvent(ev.id)}
                                            className="absolute left-14 right-3 rounded-lg px-3 py-1.5 border flex-col"
                                            style={{
                                                top: isNaN(top) ? 0 : top,
                                                height: isNaN(height) || height < 24 ? 24 : height,
                                                backgroundColor: ev.color || '#3b82f6',
                                                zIndex: 10, opacity: 0.92,
                                                borderColor: 'rgba(0,0,0,0.15)'
                                            }}
                                        >
                                            <Text className="text-white font-bold text-sm" numberOfLines={1}>{ev.title}</Text>
                                            {(isNaN(height) ? 0 : height) >= 40 && (
                                                <Text className="text-white text-[10px] font-medium mt-0.5" style={{ opacity: 0.8 }} numberOfLines={1}>
                                                    {ev.startTime + ' - ' + ev.endTime}
                                                </Text>
                                            )}
                                        </TouchableOpacity>
                                    );
                                })}

                                {/* Current time line */}
                                {todayStr === selectedDate && (() => {
                                    const now = new Date();
                                    const cTop = (now.getHours() * 64) + (now.getMinutes() / 60 * 64);
                                    return (
                                        <View className="absolute left-14 right-0 border-t-2 border-red-500 z-20 flex-row" style={{ top: cTop }}>
                                            <View className="w-2.5 h-2.5 rounded-full bg-red-500 absolute -left-1.5 -top-1.5" />
                                        </View>
                                    );
                                })()}
                            </View>
                            <View className="h-20" />
                        </ScrollView>
                    </View>
                )}

                {/* Bottom padding */}
                <View className="h-24" />
            </ScrollView>

            {/* Event Detail Modal */}
            <Modal visible={detailEvent !== null} animationType="slide" transparent={true}>
                <View className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0, 0, 0, 0.7)' }}>
                    <View className="bg-slate-800 rounded-t-3xl pt-6 px-6 pb-10 border-t border-slate-700">
                        {detailEvent && (
                            <View>
                                {/* Header with color bar */}
                                <View className="flex-row items-start mb-5">
                                    <View className="w-1.5 rounded-full mr-4 self-stretch" style={{ backgroundColor: detailEvent.color || '#3b82f6' }} />
                                    <View className="flex-1">
                                        <Text className="text-white font-black text-2xl">{detailEvent.title}</Text>
                                        {detailEvent.description ? (
                                            <Text className="text-slate-400 text-sm mt-1 leading-5">{detailEvent.description}</Text>
                                        ) : null}
                                    </View>
                                    <TouchableOpacity
                                        onPress={() => setDetailEvent(null)}
                                        className="p-2 bg-slate-700 rounded-full ml-3"
                                    >
                                        <Feather name="x" size={20} color="#94a3b8" />
                                    </TouchableOpacity>
                                </View>

                                {/* Detail rows */}
                                <View className="bg-slate-900 rounded-2xl p-4" style={{ gap: 16 }}>
                                    {/* Date */}
                                    <View className="flex-row items-center">
                                        <View className="w-10 h-10 bg-slate-800 rounded-xl items-center justify-center mr-3">
                                            <Feather name="calendar" size={18} color="#6366f1" />
                                        </View>
                                        <View>
                                            <Text className="text-slate-500 text-[10px] font-bold uppercase">Data</Text>
                                            <Text className="text-white font-bold">
                                                {(() => {
                                                    const d = new Date(detailEvent.date + 'T12:00:00');
                                                    return String(d.getDate()).padStart(2, '0') + ' de ' + MONTHS_PT[d.getMonth()] + ' de ' + String(d.getFullYear());
                                                })()}
                                            </Text>
                                        </View>
                                    </View>

                                    {/* Time */}
                                    <View className="flex-row items-center">
                                        <View className="w-10 h-10 bg-slate-800 rounded-xl items-center justify-center mr-3">
                                            <Feather name="clock" size={18} color="#6366f1" />
                                        </View>
                                        <View>
                                            <Text className="text-slate-500 text-[10px] font-bold uppercase">Horário</Text>
                                            <Text className="text-white font-bold">
                                                {detailEvent.isAllDay ? 'Dia inteiro' : (detailEvent.startTime + ' - ' + detailEvent.endTime)}
                                            </Text>
                                        </View>
                                    </View>

                                    {/* Repeat */}
                                    {detailEvent.repeat !== 'none' && (
                                        <View className="flex-row items-center">
                                            <View className="w-10 h-10 bg-slate-800 rounded-xl items-center justify-center mr-3">
                                                <Feather name="repeat" size={18} color="#6366f1" />
                                            </View>
                                            <View className="flex-1">
                                                <Text className="text-slate-500 text-[10px] font-bold uppercase">Repetição</Text>
                                                <Text className="text-white font-bold">{getRepeatLabel(detailEvent)}</Text>
                                                {detailEvent.repeatEndDate ? (
                                                    <Text className="text-slate-500 text-[10px] font-semibold mt-0.5">
                                                        {'Até ' + detailEvent.repeatEndDate.split('-').reverse().join('/')}
                                                    </Text>
                                                ) : null}
                                            </View>
                                        </View>
                                    )}
                                </View>

                                {/* Delete button */}
                                <TouchableOpacity
                                    onPress={() => {
                                        Alert.alert(
                                            'Excluir Evento',
                                            'Tem certeza que deseja excluir "' + detailEvent.title + '"?',
                                            [
                                                { text: 'Cancelar', style: 'cancel' },
                                                {
                                                    text: 'Excluir', style: 'destructive',
                                                    onPress: () => { handleDeleteEvent(detailEvent.id); setDetailEvent(null); }
                                                }
                                            ]
                                        );
                                    }}
                                    className="flex-row items-center justify-center p-4 mt-5 bg-red-500 rounded-2xl" style={{ opacity: 0.15 }}
                                >
                                    <Feather name="trash-2" size={18} color="#ef4444" />
                                    <Text className="text-red-500 font-black ml-2 text-base">Excluir Evento</Text>
                                </TouchableOpacity>
                            </View>
                        )}
                    </View>
                </View>
            </Modal>

            {/* Add Event Modal */}
            <Modal visible={modalVisible} animationType="slide" transparent={true}>
                <View className="flex-1 justify-end" style={{ backgroundColor: 'rgba(15, 23, 42, 0.9)' }}>
                    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                        <View className="bg-slate-800 rounded-t-3xl pt-6 px-6 pb-10 border-t border-slate-700">

                            <View className="flex-row justify-between items-center mb-6">
                                <Text className="text-2xl font-black text-white">Criar Evento</Text>
                                <TouchableOpacity onPress={closeModal} className="p-2 bg-slate-700 rounded-full" style={{ opacity: 0.5 }}>
                                    <Feather name="x" size={24} color="#94a3b8" />
                                </TouchableOpacity>
                            </View>

                            <ScrollView showsVerticalScrollIndicator={false} className="max-h-[80vh]">

                                <Text className="text-slate-400 font-bold text-xs uppercase mb-2 ml-1">Título</Text>
                                <TextInput
                                    value={title} onChangeText={setTitle}
                                    placeholder="Ex: Reunião de Planejamento" placeholderTextColor="#64748b"
                                    className="bg-slate-900 border border-slate-700 rounded-xl p-4 text-white font-bold mb-4"
                                />

                                <Text className="text-slate-400 font-bold text-xs uppercase mb-2 ml-1">Descrição</Text>
                                <TextInput
                                    value={description} onChangeText={setDescription}
                                    placeholder="Adicionar detalhes..." placeholderTextColor="#64748b"
                                    multiline
                                    className="bg-slate-900 border border-slate-700 rounded-xl p-4 text-white mb-4 min-h-[80px]"
                                />

                                <View className="flex-row justify-between items-center bg-slate-900 border border-slate-700 rounded-xl p-4 mb-4">
                                    <View className="flex-row items-center">
                                        <Feather name="clock" size={20} color="#94a3b8" />
                                        <Text className="text-white font-bold ml-3">Dia inteiro</Text>
                                    </View>
                                    <Switch value={isAllDay} onValueChange={setIsAllDay}
                                        trackColor={{ false: "#334155", true: "#6366f1" }} thumbColor="#ffffff" />
                                </View>

                                <TouchableOpacity
                                    onPress={() => setShowDatePicker(true)}
                                    className="flex-row justify-between items-center bg-slate-900 border border-slate-700 rounded-xl p-4 mb-4"
                                >
                                    <View className="flex-row items-center">
                                        <Feather name="calendar" size={20} color="#94a3b8" />
                                        <Text className="text-white font-bold ml-3">Data</Text>
                                    </View>
                                    <Text className="text-white font-semibold">
                                        {`${String(startDate.getDate()).padStart(2, '0')}/${String(startDate.getMonth() + 1).padStart(2, '0')}/${startDate.getFullYear()}`}
                                    </Text>
                                </TouchableOpacity>
                                {showDatePicker && (
                                    <DateTimePicker value={startDate} mode="date" display="default"
                                        onChange={(ev, sel) => { setShowDatePicker(Platform.OS === 'ios'); if (sel) setStartDate(sel); }} />
                                )}

                                {!isAllDay && (
                                    <View className="flex-row justify-between mb-4" style={{ gap: 12 }}>
                                        <TouchableOpacity onPress={() => setShowStartTimePicker(true)}
                                            className="flex-1 flex-row justify-between items-center bg-slate-900 border border-slate-700 rounded-xl p-4">
                                            <Text className="text-slate-400 font-bold">Início</Text>
                                            <Text className="text-white font-bold">
                                                {startTime.getHours().toString().padStart(2, '0') + ':' + startTime.getMinutes().toString().padStart(2, '0')}
                                            </Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity onPress={() => setShowEndTimePicker(true)}
                                            className="flex-1 flex-row justify-between items-center bg-slate-900 border border-slate-700 rounded-xl p-4">
                                            <Text className="text-slate-400 font-bold">Término</Text>
                                            <Text className="text-white font-bold">
                                                {endTime.getHours().toString().padStart(2, '0') + ':' + endTime.getMinutes().toString().padStart(2, '0')}
                                            </Text>
                                        </TouchableOpacity>
                                    </View>
                                )}

                                {showStartTimePicker && (
                                    <DateTimePicker value={startTime} mode="time" is24Hour={true}
                                        onChange={(ev, sel) => { setShowStartTimePicker(Platform.OS === 'ios'); if (sel) setStartTime(sel); }} />
                                )}
                                {showEndTimePicker && (
                                    <DateTimePicker value={endTime} mode="time" is24Hour={true}
                                        onChange={(ev, sel) => { setShowEndTimePicker(Platform.OS === 'ios'); if (sel) setEndTime(sel); }} />
                                )}

                                {/* Repeat Selector */}
                                <TouchableOpacity
                                    onPress={() => setShowRepeatModal(true)}
                                    className="flex-row justify-between items-center bg-slate-900 border border-slate-700 rounded-xl p-4 mb-4"
                                >
                                    <View className="flex-row items-center">
                                        <Feather name="repeat" size={20} color="#94a3b8" />
                                        <Text className="text-white font-bold ml-3">Repetição</Text>
                                    </View>
                                    <View className="flex-row items-center">
                                        <Text className="text-indigo-400 font-semibold text-sm mr-1">
                                            {repeat === 'none' ? 'Não repete' : repeat === 'daily' ? 'Diário' : repeat === 'weekdays' ? 'Dias úteis' : repeat === 'weekly' ? 'Semanal' : repeat === 'biweekly' ? 'Quinzenal' : repeat === 'monthly' ? 'Mensal' : repeat === 'yearly' ? 'Anual' : 'Personalizado'}
                                        </Text>
                                        <Feather name="chevron-right" size={16} color="#6366f1" />
                                    </View>
                                </TouchableOpacity>

                                {/* Repeat Config Modal */}
                                <Modal visible={showRepeatModal} animationType="slide" transparent={true}>
                                    <View className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0,0,0,0.7)' }}>
                                        <View className="bg-slate-800 rounded-t-3xl pt-5 px-5 pb-10 border-t border-slate-700">
                                            <View className="flex-row justify-between items-center mb-5">
                                                <Text className="text-xl font-black text-white">Repetição</Text>
                                                <TouchableOpacity onPress={() => setShowRepeatModal(false)} className="p-2 bg-slate-700 rounded-full">
                                                    <Feather name="check" size={20} color="#6366f1" />
                                                </TouchableOpacity>
                                            </View>

                                            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 500 }}>
                                                {/* Quick Options */}
                                                {[
                                                    { value: 'none' as RepeatType, label: 'Não repete', icon: 'x' as const },
                                                    { value: 'daily' as RepeatType, label: 'Todos os dias', icon: 'sun' as const },
                                                    { value: 'weekdays' as RepeatType, label: 'Dias úteis (Seg-Sex)', icon: 'briefcase' as const },
                                                    { value: 'weekly' as RepeatType, label: 'Toda semana', icon: 'calendar' as const },
                                                    { value: 'biweekly' as RepeatType, label: 'A cada 2 semanas', icon: 'calendar' as const },
                                                    { value: 'monthly' as RepeatType, label: 'Todo mês', icon: 'grid' as const },
                                                    { value: 'yearly' as RepeatType, label: 'Todo ano', icon: 'star' as const },
                                                    { value: 'custom' as RepeatType, label: 'Personalizado', icon: 'sliders' as const },
                                                ].map((opt) => (
                                                    <TouchableOpacity
                                                        key={opt.value}
                                                        onPress={() => setRepeat(opt.value)}
                                                        className={`flex-row items-center p-4 rounded-xl mb-1.5 ${repeat === opt.value ? 'bg-indigo-600/20 border border-indigo-500' : 'bg-slate-900 border border-transparent'}`}
                                                    >
                                                        <View className={`w-9 h-9 rounded-lg items-center justify-center mr-3 ${repeat === opt.value ? 'bg-indigo-600' : 'bg-slate-800'}`}>
                                                            <Feather name={opt.icon} size={16} color={repeat === opt.value ? '#fff' : '#94a3b8'} />
                                                        </View>
                                                        <Text className={`font-bold text-sm flex-1 ${repeat === opt.value ? 'text-white' : 'text-slate-300'}`}>
                                                            {opt.label}
                                                        </Text>
                                                        {repeat === opt.value && <Feather name="check" size={18} color="#6366f1" />}
                                                    </TouchableOpacity>
                                                ))}

                                                {/* Custom repeat options */}
                                                {repeat === 'custom' && (
                                                    <View className="bg-slate-900 rounded-xl p-4 mt-2 mb-2 border border-slate-700">
                                                        <Text className="text-slate-400 font-bold text-[10px] uppercase mb-3">Intervalo</Text>
                                                        <View className="flex-row items-center mb-4">
                                                            <Text className="text-white font-bold mr-3">A cada</Text>
                                                            <TouchableOpacity
                                                                onPress={() => setRepeatInterval(Math.max(1, repeatInterval - 1))}
                                                                className="w-9 h-9 bg-slate-800 rounded-lg items-center justify-center border border-slate-700"
                                                            >
                                                                <Feather name="minus" size={16} color="#94a3b8" />
                                                            </TouchableOpacity>
                                                            <View className="w-12 h-9 items-center justify-center mx-2 bg-indigo-600 rounded-lg">
                                                                <Text className="text-white font-black text-base">{String(repeatInterval)}</Text>
                                                            </View>
                                                            <TouchableOpacity
                                                                onPress={() => setRepeatInterval(repeatInterval + 1)}
                                                                className="w-9 h-9 bg-slate-800 rounded-lg items-center justify-center border border-slate-700"
                                                            >
                                                                <Feather name="plus" size={16} color="#94a3b8" />
                                                            </TouchableOpacity>
                                                            <Text className="text-white font-bold ml-3">
                                                                {repeatDays.length > 0 ? 'semana(s)' : 'dia(s)'}
                                                            </Text>
                                                        </View>

                                                        <Text className="text-slate-400 font-bold text-[10px] uppercase mb-3">Dias da semana</Text>
                                                        <View className="flex-row justify-between mb-2">
                                                            {WEEKDAY_LABELS.map((label, idx) => (
                                                                <TouchableOpacity
                                                                    key={idx}
                                                                    onPress={() => toggleRepeatDay(idx)}
                                                                    className={`w-10 h-10 rounded-full items-center justify-center border ${repeatDays.includes(idx) ? 'bg-indigo-600 border-indigo-500' : 'bg-slate-800 border-slate-700'}`}
                                                                >
                                                                    <Text className={`font-black text-xs ${repeatDays.includes(idx) ? 'text-white' : 'text-slate-400'}`}>
                                                                        {label}
                                                                    </Text>
                                                                </TouchableOpacity>
                                                            ))}
                                                        </View>
                                                        <Text className="text-slate-600 text-[10px] font-semibold">
                                                            {'Deixe vazio para repetir por dias corridos'}
                                                        </Text>
                                                    </View>
                                                )}

                                                {/* End date (for all repeat types except none) */}
                                                {repeat !== 'none' && (
                                                    <View className="bg-slate-900 rounded-xl p-4 mt-2 border border-slate-700">
                                                        <Text className="text-slate-400 font-bold text-[10px] uppercase mb-3">Termina em</Text>
                                                        <View className="flex-row" style={{ gap: 8 }}>
                                                            <TouchableOpacity
                                                                onPress={() => { setRepeatEndDate(null); setShowRepeatEndPicker(false); }}
                                                                className={`flex-1 py-2.5 rounded-lg items-center border ${!repeatEndDate ? 'bg-indigo-600/20 border-indigo-500' : 'bg-slate-800 border-slate-700'}`}
                                                            >
                                                                <Text className={`font-bold text-xs ${!repeatEndDate ? 'text-indigo-400' : 'text-slate-400'}`}>Para sempre</Text>
                                                            </TouchableOpacity>
                                                            <TouchableOpacity
                                                                onPress={() => {
                                                                    if (!repeatEndDate) {
                                                                        const d = new Date();
                                                                        d.setMonth(d.getMonth() + 3);
                                                                        setRepeatEndDate(d);
                                                                    }
                                                                    setShowRepeatEndPicker(true);
                                                                }}
                                                                className={`flex-1 py-2.5 rounded-lg items-center border ${repeatEndDate ? 'bg-indigo-600/20 border-indigo-500' : 'bg-slate-800 border-slate-700'}`}
                                                            >
                                                                <Text className={`font-bold text-xs ${repeatEndDate ? 'text-indigo-400' : 'text-slate-400'}`}>
                                                                    {repeatEndDate ? String(repeatEndDate.getDate()).padStart(2, '0') + '/' + String(repeatEndDate.getMonth() + 1).padStart(2, '0') + '/' + String(repeatEndDate.getFullYear()) : 'Escolher data'}
                                                                </Text>
                                                            </TouchableOpacity>
                                                        </View>
                                                        {showRepeatEndPicker && repeatEndDate && (
                                                            <View className="mt-3">
                                                                <DateTimePicker
                                                                    value={repeatEndDate}
                                                                    mode="date"
                                                                    display="default"
                                                                    minimumDate={new Date()}
                                                                    onChange={(ev, sel) => { setShowRepeatEndPicker(Platform.OS === 'ios'); if (sel) setRepeatEndDate(sel); }}
                                                                />
                                                            </View>
                                                        )}
                                                    </View>
                                                )}

                                                <View className="h-10" />
                                            </ScrollView>
                                        </View>
                                    </View>
                                </Modal>

                                <Text className="text-slate-400 font-bold text-xs uppercase mb-2 ml-1 mt-2">Cor</Text>
                                <View className="flex-row flex-wrap mb-8">
                                    {EVENT_COLORS.map(color => (
                                        <TouchableOpacity key={color} onPress={() => setSelectedColor(color)}
                                            style={{ backgroundColor: color }}
                                            className={`w-10 h-10 rounded-full m-1 items-center justify-center border-2 ${selectedColor === color ? 'border-white' : 'border-transparent'}`}>
                                            {selectedColor === color && <Feather name="check" size={20} color="white" />}
                                        </TouchableOpacity>
                                    ))}
                                </View>

                                <TouchableOpacity onPress={handleSaveEvent}
                                    className={`p-4 rounded-2xl items-center w-full ${title.trim() ? 'bg-indigo-600' : 'bg-slate-700'}`}
                                    style={{ opacity: title.trim() ? 1 : 0.5 }} disabled={!title.trim()}>
                                    <Text className="text-white font-black text-lg">Salvar Evento</Text>
                                </TouchableOpacity>

                                <View className="h-20" />
                            </ScrollView>
                        </View>
                    </KeyboardAvoidingView>
                </View>
            </Modal>
        </View>
    );
});

export default AgendaScreen;
