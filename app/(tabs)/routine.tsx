import { Feather, Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { addDoc, collection, deleteDoc, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import AgendaTabContent from '../../components/AgendaTabContent';
import ErrorBoundary from '../../components/ErrorBoundary';
import SummaryTabContent from '../../components/SummaryTabContent';
import { auth, db } from '../../firebaseConfig';

type TabType = 'habits' | 'agenda' | 'summary';
type HabitConfigType = 'daily' | 'specific_days';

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

function getLocalYYYYMMDD(date: Date) {
    const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return d.toISOString().split('T')[0];
}

function getDayName(dateStr: string) {
    const parts = dateStr.split('-');
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    const names = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    return names[d.getDay()];
}

function formatDayAndMonth(dateStr: string) {
    const parts = dateStr.split('-');
    return `${parts[2]}/${parts[1]}`;
}

function isHabitDay(habit: Habit, dateStr: string) {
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

function calculateStreak(habit: Habit, todayStr: string) {
    let streak = 0;
    const parts = todayStr.split('-');
    let currentD = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));

    while (true) {
        const dStr = getLocalYYYYMMDD(currentD);
        if (dStr < habit.createdAt.substring(0, 10)) break;

        const isDayForHabit = isHabitDay(habit, dStr);
        const isCompleted = habit.completedDates && habit.completedDates.includes(dStr);

        if (isDayForHabit) {
            if (isCompleted) {
                streak++;
            } else {
                if (dStr !== todayStr) {
                    break;
                }
            }
        }
        currentD.setDate(currentD.getDate() - 1);
    }
    return streak;
}

const WEEK_DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const HABIT_TEMPLATES = [
    {
        id: 'water',
        title: 'Beber Água',
        icon: 'droplet',
        color: 'bg-blue-500',
        desc: 'Meta de hidratação diária',
        isGoal: true,
        goalValue: '2000',
        goalUnit: 'ml',
        configType: 'daily',
        selectedDays: []
    },
    {
        id: 'read',
        title: 'Ler Livro',
        icon: 'book-open',
        color: 'bg-indigo-500',
        desc: 'Leia pelo menos 15 páginas',
        isGoal: true,
        goalValue: '15',
        goalUnit: 'páginas',
        configType: 'daily',
        selectedDays: []
    },
    {
        id: 'run',
        title: 'Corrida',
        icon: 'activity',
        color: 'bg-orange-500',
        desc: 'Exercício de cardio na semana',
        isGoal: true,
        goalValue: '3',
        goalUnit: 'km',
        configType: 'specific_days',
        selectedDays: [1, 3, 5] // Seg, Qua, Sex
    },
    {
        id: 'meditation',
        title: 'Meditação',
        icon: 'wind',
        color: 'bg-teal-500',
        desc: 'Encontre seu centro de paz',
        isGoal: true,
        goalValue: '10',
        goalUnit: 'min',
        configType: 'daily',
        selectedDays: []
    },
    {
        id: 'no_phone',
        title: 'Detox Digital',
        icon: 'smartphone',
        color: 'bg-rose-500',
        desc: 'Horas sem o uso do celular',
        isGoal: true,
        goalValue: '2',
        goalUnit: 'horas',
        configType: 'daily',
        selectedDays: []
    },
    {
        id: 'gym',
        title: 'Academia',
        icon: 'target',
        color: 'bg-purple-500',
        desc: 'Treino de força e hipertrofia',
        isGoal: false,
        goalValue: '',
        goalUnit: '',
        configType: 'specific_days',
        selectedDays: [1, 2, 3, 4, 5] // Seg a Sex
    },
    {
        id: 'study',
        title: 'Estudar',
        icon: 'edit-3',
        color: 'bg-amber-500',
        desc: 'Aproveitar para aprender',
        isGoal: true,
        goalValue: '1',
        goalUnit: 'hora',
        configType: 'daily',
        selectedDays: []
    },
    {
        id: 'sleep',
        title: 'Dormir Cedo',
        icon: 'moon',
        color: 'bg-sky-500',
        desc: 'Dormir as vitais 8 horas',
        isGoal: false,
        goalValue: '',
        goalUnit: '',
        configType: 'daily',
        selectedDays: []
    }
];

const HabitListItem = ({ habit, selectedDateStr, todayStr, toggleHabit, openProgressModal }: any) => {
    const isDone = habit.completedDates?.includes(selectedDateStr);
    const currentStreak = calculateStreak(habit, todayStr);

    // Animação de preenchimento
    const fillAnim = React.useRef(new Animated.Value(0)).current;

    const handlePressIn = () => {
        if (selectedDateStr !== todayStr) return;
        Animated.timing(fillAnim, {
            toValue: 1,
            duration: 800, // 800ms para segurar
            useNativeDriver: false,
        }).start();
    };

    const handlePressOut = () => {
        if (selectedDateStr !== todayStr) return;
        Animated.timing(fillAnim, {
            toValue: 0,
            duration: 300,
            useNativeDriver: false,
        }).start();
    };

    const handleLongPress = () => {
        if (selectedDateStr !== todayStr) {
            Alert.alert("Aviso", "Apenas hábitos do dia atual podem ser alterados.");
        } else {
            toggleHabit(habit);
            fillAnim.setValue(0);
        }
    };

    const handlePress = () => {
        if (selectedDateStr !== todayStr) {
            Alert.alert("Aviso", "Apenas hábitos do dia atual podem ser alterados.");
        } else if (habit.isGoal && !isDone) {
            openProgressModal(habit);
        } else if (!habit.isGoal) {
            // Talvez uma notificação toast ou alert suave 
            // alert('Segure pressionado para mudar o status.');
        }
    };

    const fillWidth = fillAnim.interpolate({
        inputRange: [0, 1],
        outputRange: ['0%', '100%']
    });

    return (
        <Pressable
            onPress={handlePress}
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            onLongPress={handleLongPress}
            delayLongPress={800}
            className={`flex-row items-center p-4 rounded-2xl mb-3 border overflow-hidden ${isDone ? 'bg-emerald-900/10 border-emerald-500/20' : 'bg-slate-800 border-slate-700/50'}`}
        >
            <Animated.View
                style={{
                    position: 'absolute',
                    left: 0, top: 0, bottom: 0,
                    width: fillWidth,
                    backgroundColor: isDone ? 'rgba(239, 68, 68, 0.2)' : 'rgba(16, 185, 129, 0.2)',
                }}
            />

            <View className={`w-7 h-7 rounded-xl border-2 mr-4 items-center justify-center relative z-10 ${isDone ? 'bg-emerald-500 border-emerald-500' : 'border-slate-500 bg-slate-700/50'}`}>
                {isDone && <Feather name="check" size={16} color="white" />}
            </View>
            <View className="flex-1 mr-2 relative z-10">
                <Text className={`text-base font-bold ${isDone ? 'text-slate-500 line-through' : 'text-white'}`}>
                    {habit.title}
                </Text>
                {habit.time ? (
                    <Text className="text-indigo-400 text-[10px] uppercase tracking-wider font-bold mt-1"><Feather name="clock" size={10} />  {habit.time}</Text>
                ) : null}
                {habit.isGoal && habit.goalValue && (
                    <Text className="text-indigo-300 text-xs font-bold mt-1">
                        Progresso: {habit.goalProgress?.[selectedDateStr] || 0} / {habit.goalValue} {habit.goalUnit}
                    </Text>
                )}
            </View>

            {/* Streak Badge */}
            <View className={`relative z-10 items-center justify-center px-3 py-1.5 rounded-xl border flex-row ${currentStreak > 0 ? (isDone ? 'bg-orange-500/10 border-orange-500/20' : 'bg-slate-900/50 border-slate-700/50') : 'bg-slate-900/50 border-transparent'}`}>
                <Text className={`font-black mr-1.5 ${currentStreak > 0 ? 'text-orange-400' : 'text-slate-600'}`}>{currentStreak}</Text>
                <Ionicons name="flame" size={16} color={currentStreak > 0 ? "#fb923c" : "#475569"} />
            </View>
        </Pressable>
    );
};

const WaterProgressModalComponent = ({ h, currentProgress, goal, percentage, progressInputValue, setProgressInputValue, handleSaveProgress, setProgressModalVisible }: any) => {
    const fillAnim = React.useRef(new Animated.Value(currentProgress > goal ? 100 : percentage)).current;

    React.useEffect(() => {
        Animated.timing(fillAnim, {
            toValue: percentage > 100 ? 100 : percentage,
            duration: 800,
            useNativeDriver: false,
        }).start();
    }, [percentage]);

    const fillHeight = fillAnim.interpolate({
        inputRange: [0, 100],
        outputRange: ['0%', '100%']
    });

    return (
        <View className="bg-slate-800 rounded-3xl p-6 w-11/12 border border-blue-500/30 items-center shadow-lg shadow-blue-500/20">
            <View className="flex-row items-center mb-2">
                <Feather name="droplet" size={24} color="#3b82f6" />
                <Text className="text-white text-xl font-black ml-2">Água Consumida</Text>
            </View>
            <Text className="text-slate-400 font-bold mb-6 text-xs">{currentProgress} / {goal} {h.goalUnit}</Text>

            <View className="w-24 h-48 border-4 border-slate-700/80 rounded-b-3xl border-t-0 p-1 mb-6 bg-slate-900 overflow-hidden">
                <View className="flex-1 justify-end">
                    <Animated.View style={{ height: fillHeight as any }} className="bg-blue-500 w-full rounded-b-2xl opacity-80" />
                </View>
            </View>

            <View className="flex-row flex-wrap justify-center mb-6 w-full">
                {[100, 200, 300, 500].map(v => (
                    <TouchableOpacity
                        key={v}
                        onPress={() => handleSaveProgress(v)}
                        className="bg-slate-700 border border-slate-600 rounded-full px-4 py-2 m-1 w-20 items-center"
                    >
                        <Text className="text-blue-400 font-bold text-xs">+{v}ml</Text>
                    </TouchableOpacity>
                ))}
            </View>

            <View className="flex-row w-full space-x-3">
                <TextInput
                    placeholder="Outro valor"
                    placeholderTextColor="#64748b"
                    value={progressInputValue}
                    onChangeText={setProgressInputValue}
                    keyboardType="numeric"
                    className="bg-slate-900 border border-slate-700 rounded-xl p-3 text-white font-bold flex-1 text-center"
                />
                <TouchableOpacity onPress={() => handleSaveProgress()} className="bg-blue-600 p-3 rounded-xl justify-center items-center px-4 shadow-lg shadow-blue-500/30">
                    <Feather name="plus" size={20} color="white" />
                </TouchableOpacity>
            </View>

            <TouchableOpacity onPress={() => setProgressModalVisible(false)} className="bg-transparent mt-4 p-2 rounded-xl w-full items-center">
                <Text className="text-slate-400 font-bold">Fechar</Text>
            </TouchableOpacity>
        </View>
    );
};

const BarProgressModalComponent = ({ h, currentProgress, goal, percentage, progressInputValue, setProgressInputValue, handleSaveProgress, setProgressModalVisible, iconTheme, titleTheme }: any) => {
    const fillAnim = React.useRef(new Animated.Value(currentProgress > goal ? 100 : percentage)).current;

    React.useEffect(() => {
        Animated.timing(fillAnim, {
            toValue: percentage > 100 ? 100 : percentage,
            duration: 800,
            useNativeDriver: false,
        }).start();
    }, [percentage]);

    const fillWidth = fillAnim.interpolate({
        inputRange: [0, 100],
        outputRange: ['0%', '100%']
    });

    return (
        <View className={`bg-slate-800 rounded-3xl p-6 w-11/12 border ${iconTheme.borderColor} items-center shadow-lg ${iconTheme.shadowColor}`}>
            <View className="flex-row items-center mb-2">
                <Feather name={iconTheme.name} size={24} color={iconTheme.colorHex} />
                <Text className="text-white text-xl font-black ml-2">{titleTheme}</Text>
            </View>
            <Text className="text-slate-400 font-bold mb-6 text-xs">{currentProgress} / {goal} {h.goalUnit}</Text>

            {/* Barra de progresso animada */}
            <View className="w-full h-3 bg-slate-900 rounded-full mb-8 overflow-hidden">
                <Animated.View className={`h-full ${iconTheme.bgClass}`} style={{ width: fillWidth as any }} />
            </View>

            <View className="flex-row flex-wrap justify-center mb-6 w-full">
                {iconTheme.quickOptions.map((v: number) => (
                    <TouchableOpacity
                        key={v}
                        onPress={() => handleSaveProgress(v)}
                        className="bg-slate-700 border border-slate-600 rounded-full px-4 py-2 m-1 w-20 items-center"
                    >
                        <Text className={`${iconTheme.textColor} font-bold text-xs`}>+{v} {iconTheme.hideUnit ? '' : h.goalUnit}</Text>
                    </TouchableOpacity>
                ))}
            </View>
            <View className="flex-row w-full space-x-3">
                <TextInput
                    placeholder="Exato"
                    placeholderTextColor="#64748b"
                    value={progressInputValue}
                    onChangeText={setProgressInputValue}
                    keyboardType="numeric"
                    className="bg-slate-900 border border-slate-700 rounded-xl p-3 text-white font-bold flex-1 text-center"
                />
                <TouchableOpacity onPress={() => handleSaveProgress()} className={`${iconTheme.bgClassAlt} p-3 rounded-xl justify-center items-center px-4`}>
                    <Feather name="plus" size={20} color="white" />
                </TouchableOpacity>
            </View>
            <TouchableOpacity onPress={() => setProgressModalVisible(false)} className="bg-transparent mt-4 p-2 rounded-xl w-full items-center">
                <Text className="text-slate-400 font-bold">Fechar</Text>
            </TouchableOpacity>
        </View>
    );
};

const MeditationProgressModalComponent = ({ h, currentProgress, goal, percentage, progressInputValue, setProgressInputValue, handleSaveProgress, setProgressModalVisible }: any) => {
    const fillAnim = React.useRef(new Animated.Value(percentage)).current;
    const pulseAnim = React.useRef(new Animated.Value(1)).current;

    React.useEffect(() => {
        Animated.spring(fillAnim, {
            toValue: Math.max(20, percentage),
            friction: 4,
            useNativeDriver: false,
        }).start();
    }, [percentage]);

    React.useEffect(() => {
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(pulseAnim, { toValue: 1.1, duration: 1500, useNativeDriver: false }),
                Animated.timing(pulseAnim, { toValue: 1, duration: 1500, useNativeDriver: false }),
            ])
        );
        loop.start();
        return () => loop.stop();
    }, []);

    const sizeFill = fillAnim.interpolate({ inputRange: [0, 100], outputRange: ['20%', '100%'] });

    return (
        <View className="bg-slate-800 rounded-3xl p-6 w-11/12 border border-teal-500/30 items-center shadow-lg shadow-teal-500/20">
            <View className="flex-row items-center mb-2">
                <Feather name="wind" size={24} color="#14b8a6" />
                <Text className="text-white text-xl font-black ml-2">Tempo de Relaxamento</Text>
            </View>
            <Text className="text-slate-400 font-bold mb-6 text-xs">{currentProgress} / {goal} {h.goalUnit}</Text>

            {/* Círculo de Meditação Animado */}
            <Animated.View className="w-32 h-32 rounded-full border-4 border-slate-700 items-center justify-center mb-6 bg-slate-900 relative" style={{ transform: [{ scale: pulseAnim as any }] }}>
                <Animated.View className="absolute bg-teal-500/20 rounded-full" style={{ width: sizeFill as any, height: sizeFill as any }} />
                <Feather name="headphones" size={32} color={percentage >= 100 ? "#14b8a6" : "#475569"} />
            </Animated.View>

            <View className="flex-row flex-wrap justify-center mb-6 w-full">
                {[5, 10, 15, 30].map(v => (
                    <TouchableOpacity
                        key={v}
                        onPress={() => handleSaveProgress(v)}
                        className="bg-slate-700 border border-slate-600 rounded-full px-4 py-2 m-1 w-20 items-center"
                    >
                        <Text className="text-teal-400 font-bold text-xs">+{v} min</Text>
                    </TouchableOpacity>
                ))}
            </View>
            <View className="flex-row w-full space-x-3">
                <TextInput
                    placeholder="Exato"
                    placeholderTextColor="#64748b"
                    value={progressInputValue}
                    onChangeText={setProgressInputValue}
                    keyboardType="numeric"
                    className="bg-slate-900 border border-slate-700 rounded-xl p-3 text-white font-bold flex-1 text-center"
                />
                <TouchableOpacity onPress={() => handleSaveProgress()} className="bg-teal-600 p-3 rounded-xl justify-center items-center px-4">
                    <Feather name="plus" size={20} color="white" />
                </TouchableOpacity>
            </View>
            <TouchableOpacity onPress={() => setProgressModalVisible(false)} className="bg-transparent mt-4 p-2 rounded-xl w-full items-center">
                <Text className="text-slate-400 font-bold">Fechar</Text>
            </TouchableOpacity>
        </View>
    );
};

export default function RoutineScreen() {
    const user = auth.currentUser;
    const [activeTab, setActiveTab] = useState<TabType>('summary');
    const [agendaInitialDate, setAgendaInitialDate] = useState<string | null>(null);
    const agendaRef = useRef<any>(null);

    const handleNavigateToAgenda = (dateStr: string) => {
        setAgendaInitialDate(dateStr);
        setActiveTab('agenda');
    };

    const [habits, setHabits] = useState<Habit[]>([]);
    const [loading, setLoading] = useState(true);

    // Habits Tab State
    const [selectedDateObj, setSelectedDateObj] = useState(new Date());
    const selectedDateStr = useMemo(() => getLocalYYYYMMDD(selectedDateObj), [selectedDateObj]);
    const todayStr = useMemo(() => getLocalYYYYMMDD(new Date()), []);

    const [showHistoryTable, setShowHistoryTable] = useState(false);

    // Manage & Progress Modals
    const [showManageModal, setShowManageModal] = useState(false);
    const [templatesModalVisible, setTemplatesModalVisible] = useState(false);
    const [progressModalVisible, setProgressModalVisible] = useState(false);
    const [progressHabitId, setProgressHabitId] = useState<string | null>(null);
    const [progressInputValue, setProgressInputValue] = useState("");

    // Modal State
    const [modalVisible, setModalVisible] = useState(false);
    const [isEditing, setIsEditing] = useState(false);
    const [editingHabitId, setEditingHabitId] = useState<string | null>(null);
    const [newTitle, setNewTitle] = useState('');
    const [newTemplateId, setNewTemplateId] = useState<string | null>(null);
    const [newConfigType, setNewConfigType] = useState<'daily' | 'specific_days'>('daily');
    const [newSelectedDays, setNewSelectedDays] = useState<number[]>([]);
    const [newTime, setNewTime] = useState('');
    const [isGoal, setIsGoal] = useState(false);
    const [goalValue, setGoalValue] = useState('');
    const [goalUnit, setGoalUnit] = useState('');
    const [showTimePicker, setShowTimePicker] = useState(false);
    const [tempTimeContent, setTempTimeContent] = useState(new Date());

    const openCreateModal = () => {
        setIsEditing(false);
        setEditingHabitId(null);
        setNewTitle('');
        setNewTemplateId(null);
        setNewConfigType('daily');
        setNewSelectedDays([]);
        setNewTime('');
        setIsGoal(false);
        setGoalValue('');
        setGoalUnit('');
        setModalVisible(true);
    };

    const openEditModal = (habit: Habit) => {
        setIsEditing(true);
        setEditingHabitId(habit.id);
        setNewTitle(habit.title);
        setNewTemplateId(habit.templateId || null);
        setNewConfigType(habit.configType === 'specific_dates' ? 'daily' : habit.configType); // fallback
        setNewSelectedDays(habit.selectedDays || []);
        setNewTime(habit.time || '');
        setIsGoal(habit.isGoal || false);
        setGoalValue(habit.goalValue?.toString() || '');
        setGoalUnit(habit.goalUnit || '');
        setModalVisible(true);
    };

    const openProgressModal = (habit: Habit) => {
        setProgressHabitId(habit.id);
        setProgressInputValue("");
        setProgressModalVisible(true);
    };

    const handleSaveProgress = async (directValue?: number) => {
        if (!progressHabitId) return;
        const h = habits.find(x => x.id === progressHabitId);
        if (!h) return;

        let valToAdd = 0;
        if (directValue !== undefined) {
            valToAdd = directValue;
        } else {
            if (!progressInputValue) return;
            valToAdd = parseFloat(progressInputValue.replace(',', '.'));
            if (isNaN(valToAdd)) {
                Alert.alert("Aviso", "Digite um valor numérico válido.");
                return;
            }
        }

        const currentDict = h.goalProgress || {};
        const currentProgress = currentDict[selectedDateStr] || 0;
        const newProgress = Math.max(0, currentProgress + valToAdd);

        const updates: any = {
            [`goalProgress.${selectedDateStr}`]: newProgress
        };

        // Se a meta foi atingida ou ultrapassada e ainda não consta como concluído, vamos marcar
        if (h.goalValue !== undefined && newProgress >= h.goalValue) {
            const isCompleted = h.completedDates?.includes(selectedDateStr);
            if (!isCompleted) {
                const updatedCompletedDates = [...(h.completedDates || []), selectedDateStr];
                updates.completedDates = updatedCompletedDates;
            }
        }

        await updateDoc(doc(db, "habits", h.id), updates);
        setProgressModalVisible(false);
    };

    // Firebase listener
    useEffect(() => {
        if (!user) {
            setLoading(false);
            return;
        }

        const q = query(collection(db, "habits"), where("userId", "==", user.uid));
        const unsubscribe = onSnapshot(q, (snapshot) => {
            const data: Habit[] = [];
            snapshot.forEach((doc) => {
                data.push({ id: doc.id, ...doc.data() } as Habit);
            });
            setHabits(data);
            setLoading(false);
        }, (error) => {
            console.error(error);
            setLoading(false);
        });

        return () => unsubscribe();
    }, [user]);

    // Derived Habits for Checklist
    const todaysHabits = useMemo(() => {
        return habits.filter(h => isHabitDay(h, selectedDateStr)).sort((a, b) => {
            const aDone = a.completedDates?.includes(selectedDateStr) ? 1 : 0;
            const bDone = b.completedDates?.includes(selectedDateStr) ? 1 : 0;
            if (aDone !== bDone) return aDone - bDone;
            return a.title.localeCompare(b.title);
        });
    }, [habits, selectedDateStr]);

    // Derived current month days array based on HOJE
    const currentMonthDaysStrings = useMemo(() => {
        const days = [];
        const currentDate = new Date();
        const year = currentDate.getFullYear();
        const month = currentDate.getMonth();
        const daysInMonth = new Date(year, month + 1, 0).getDate();

        for (let i = 1; i <= daysInMonth; i++) {
            const d = new Date(year, month, i);
            days.push(getLocalYYYYMMDD(d));
        }
        return days;
    }, []);

    const toggleHabit = async (habit: Habit) => {
        const isCompleted = habit.completedDates?.includes(selectedDateStr);
        let updatedDates = habit.completedDates ? [...habit.completedDates] : [];
        if (isCompleted) {
            updatedDates = updatedDates.filter(d => d !== selectedDateStr);
        } else {
            updatedDates.push(selectedDateStr);
        }

        try {
            await updateDoc(doc(db, "habits", habit.id), {
                completedDates: updatedDates
            });
        } catch (e) {
            Alert.alert("Erro", "Não foi possível atualizar o hábito.");
        }
    };

    const handleDeleteHabit = (habitId: string) => {
        Alert.alert("Atenção", "Excluir hábito definitivamente?", [
            { text: "Cancelar", style: "cancel" },
            {
                text: "Excluir",
                style: "destructive",
                onPress: async () => {
                    await deleteDoc(doc(db, "habits", habitId));
                    setModalVisible(false);
                }
            }
        ]);
    };

    const handleSaveHabit = async () => {
        if (!newTitle.trim()) {
            Alert.alert('Aviso', 'O título não pode estar vazio.');
            return;
        }
        if (newConfigType === 'specific_days' && newSelectedDays.length === 0) {
            Alert.alert('Aviso', 'Selecione pelo menos um dia da semana.');
            return;
        }

        try {
            if (isEditing && editingHabitId) {
                await updateDoc(doc(db, "habits", editingHabitId), {
                    title: newTitle,
                    templateId: newTemplateId,
                    configType: newConfigType,
                    selectedDays: newSelectedDays,
                    time: newTime,
                    isGoal,
                    ...(isGoal ? { goalValue: parseFloat(goalValue.replace(',', '.')), goalUnit } : {})
                });
            } else {
                await addDoc(collection(db, "habits"), {
                    title: newTitle,
                    templateId: newTemplateId,
                    userId: user?.uid,
                    createdAt: new Date().toISOString(),
                    configType: newConfigType,
                    selectedDays: newSelectedDays,
                    selectedDates: [],
                    time: newTime,
                    completedDates: [],
                    isGoal,
                    ...(isGoal ? { goalValue: parseFloat(goalValue.replace(',', '.')), goalUnit, goalProgress: {} } : {})
                });
            }

            setModalVisible(false);
            setNewTitle('');
            setNewConfigType('daily');
            setNewSelectedDays([]);
            setNewTime('');
            setIsGoal(false);
            setGoalValue('');
            setGoalUnit('');
        } catch (e: any) {
            Alert.alert("Erro", "Não foi possível salvar o hábito.");
        }
    };

    const changeSelectedDate = (offset: number) => {
        const d = new Date(selectedDateObj);
        d.setDate(d.getDate() + offset);
        setSelectedDateObj(d);
    }

    const toggleNewDay = (index: number) => {
        if (newSelectedDays.includes(index)) {
            setNewSelectedDays(prev => prev.filter(i => i !== index));
        } else {
            setNewSelectedDays(prev => [...prev, index]);
        }
    }

    const renderTabs = () => (
        <View className="flex-row mx-6 mb-6 mt-4 p-1 bg-slate-800 rounded-xl">
            {(['summary', 'habits', 'agenda'] as TabType[]).map((tab) => (
                <TouchableOpacity
                    key={tab}
                    activeOpacity={0.8}
                    onPress={() => setActiveTab(tab)}
                    className={`flex-1 py-3 rounded-lg flex-row items-center justify-center ${activeTab === tab ? 'bg-indigo-600' : 'bg-transparent'}`}
                    style={activeTab === tab ? { shadowColor: '#6366f1', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 3.84, elevation: 5 } : {}}
                >
                    {tab === 'habits' && <Feather name="check-square" size={16} color={activeTab === tab ? 'white' : '#64748b'} />}
                    {tab === 'agenda' && <Feather name="calendar" size={16} color={activeTab === tab ? 'white' : '#64748b'} />}
                    {tab === 'summary' && <Feather name="bar-chart-2" size={16} color={activeTab === tab ? 'white' : '#64748b'} />}
                    <Text className={`font-bold ml-2 ${activeTab === tab ? 'text-white' : 'text-slate-400'}`}>
                        {tab === 'habits' ? 'Hábitos' : tab === 'agenda' ? 'Agendas' : 'Resumo'}
                    </Text>
                </TouchableOpacity>
            ))
            }
        </View >
    );

    const renderHabitsTab = () => {
        const isToday = selectedDateStr === todayStr;

        return (
            <View className="px-6 pb-20 mt-2">
                {/* Date Navigator */}
                <View className="flex-row items-center justify-between mb-8 bg-slate-800 p-2.5 rounded-2xl mx-1 shadow-sm border border-slate-700">
                    <TouchableOpacity onPress={() => changeSelectedDate(-1)} className="p-3 bg-slate-700/50 rounded-xl">
                        <Feather name="chevron-left" size={20} color="#cbd5e1" />
                    </TouchableOpacity>
                    <View className="items-center">
                        <Text className="text-white font-extrabold text-lg">{isToday ? "Hoje" : formatDayAndMonth(selectedDateStr)}</Text>
                        <Text className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">{getDayName(selectedDateStr)}</Text>
                    </View>
                    <TouchableOpacity onPress={() => changeSelectedDate(1)} className="p-3 bg-slate-700/50 rounded-xl">
                        <Feather name="chevron-right" size={20} color="#cbd5e1" />
                    </TouchableOpacity>
                </View>

                {/* Checklist */}
                <View className="mb-8">
                    <View className="flex-row justify-between items-center mb-5 ml-1">
                        <Text className="text-white text-xl font-bold">
                            Rotina do Dia <Text className="text-slate-500 font-medium text-lg ml-2">({todaysHabits.filter(h => h.completedDates?.includes(selectedDateStr)).length}/{todaysHabits.length})</Text>
                        </Text>
                        <TouchableOpacity onPress={() => setShowManageModal(true)} className="bg-slate-800 border border-slate-700 w-10 h-10 rounded-full items-center justify-center shadow-lg shadow-black/20">
                            <Feather name="list" size={16} color="#94a3b8" />
                        </TouchableOpacity>
                    </View>

                    {loading ? (
                        <ActivityIndicator size="large" color="#6366f1" className="mt-4" />
                    ) : todaysHabits.length === 0 ? (
                        <View className="bg-slate-800 p-8 rounded-3xl items-center border border-slate-700 border-dashed">
                            <Feather name="coffee" size={36} color="#475569" className="mb-4" />
                            <Text className="text-slate-400 text-center font-medium">Nenhum hábito programado para {isToday ? 'hoje' : 'esta data'}.</Text>
                        </View>
                    ) : (
                        todaysHabits.map((habit) => (
                            <HabitListItem
                                key={habit.id}
                                habit={habit}
                                selectedDateStr={selectedDateStr}
                                todayStr={todayStr}
                                toggleHabit={toggleHabit}
                                openProgressModal={openProgressModal}
                            />
                        ))
                    )}
                </View>

                {/* Tabela de Histórico extraída para o root */}
            </View>
        );
    }

    const renderAgendaTab = () => (
        <View className="flex-1 w-full h-full">
            <ErrorBoundary>
                <AgendaTabContent ref={agendaRef} initialDate={agendaInitialDate} />
            </ErrorBoundary>
        </View>
    );


    const renderSummaryTab = () => (
        <View className="flex-1 w-full h-full">
            <ErrorBoundary>
                <SummaryTabContent onNavigateToAgenda={handleNavigateToAgenda} />
            </ErrorBoundary>
        </View>
    );

    return (
        <View className="flex-1 bg-slate-900">
            {/* Header Text */}
            <View className="px-6 pt-16 pb-2">
                <View className="flex-row justify-between items-start">
                    <View>
                        <Text className="text-white text-3xl font-extrabold mb-1 tracking-tight">Rotina</Text>
                        <Text className="text-slate-400">Organize seu dia com maestria</Text>
                    </View>
                    {activeTab === 'habits' && (
                        <TouchableOpacity onPress={() => setTemplatesModalVisible(true)} className="bg-indigo-500 rounded-2xl w-12 h-12 flex items-center justify-center" style={{ elevation: 4 }}>
                            <Feather name="plus" size={24} color="white" />
                        </TouchableOpacity>
                    )}
                    {activeTab === 'agenda' && (
                        <TouchableOpacity onPress={() => agendaRef.current?.openAddEvent()} className="bg-indigo-500 rounded-2xl w-12 h-12 flex items-center justify-center" style={{ elevation: 4 }}>
                            <Feather name="plus" size={24} color="white" />
                        </TouchableOpacity>
                    )}
                </View>
            </View>

            {renderTabs()}

            {activeTab === 'habits' ? (
                <ScrollView className="flex-1 pb-24">
                    {renderHabitsTab()}
                </ScrollView>
            ) : activeTab === 'summary' ? (
                <View className="flex-1">
                    {renderSummaryTab()}
                </View>
            ) : (
                <View className="flex-1">
                    {renderAgendaTab()}
                </View>
            )}

            {/* Tabela de Histórico (DropUp FIXO) */}
            {activeTab === 'habits' && habits.length > 0 && (
                <View className="absolute bottom-0 w-full bg-slate-800 rounded-t-3xl border-t border-slate-700 shadow-xl shadow-black overflow-hidden z-20">
                    <TouchableOpacity
                        onPress={() => setShowHistoryTable(!showHistoryTable)}
                        className="p-5 flex-row justify-between items-center bg-slate-800"
                        activeOpacity={0.7}
                    >
                        <View className="flex-row items-center">
                            <Feather name="bar-chart-2" size={20} color="#818cf8" />
                            <Text className="text-white font-bold text-base ml-3">Histórico de Hábitos</Text>
                        </View>
                        <View className="flex-row items-center">
                            <Text className="text-slate-400 text-xs mr-2">{currentMonthDaysStrings.length} Dias</Text>
                            <Feather name={showHistoryTable ? "chevron-down" : "chevron-up"} size={20} color="#94a3b8" />
                        </View>
                    </TouchableOpacity>

                    {showHistoryTable && (
                        <View className="border-t border-slate-700 pt-4 pb-6 px-1 bg-slate-800/90">
                            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                                <View>
                                    {/* Table Header */}
                                    <View className="flex-row mb-4 pl-32 items-center border-b border-slate-700/50 pb-2">
                                        {currentMonthDaysStrings.map((dayStr, i) => (
                                            <View key={i} className="w-12 items-center justify-center">
                                                <Text className="text-[10px] text-slate-400 uppercase font-bold">{getDayName(dayStr)}</Text>
                                                <Text className="text-xs text-white font-semibold mt-0.5">{dayStr.split('-')[2]}</Text>
                                            </View>
                                        ))}
                                    </View>

                                    {/* Table Rows (Habits) */}
                                    {habits.map((habit) => {
                                        let totalDaysThisMonth = 0;
                                        let completedDaysThisMonth = 0;

                                        currentMonthDaysStrings.forEach(dayStr => {
                                            if (isHabitDay(habit, dayStr)) {
                                                totalDaysThisMonth++;
                                                if (habit.completedDates?.includes(dayStr)) {
                                                    completedDaysThisMonth++;
                                                }
                                            }
                                        });

                                        return (
                                            <View key={habit.id} className="flex-row mb-3 items-center">
                                                {/* Habit Name Column */}
                                                <View className="absolute left-0 w-32 pl-4 justify-center h-10 z-10 bg-slate-800">
                                                    <Text className="text-slate-300 font-medium text-xs truncate" numberOfLines={1}>{habit.title}</Text>
                                                    <Text className="text-slate-500 font-bold text-[10px] truncate mt-0.5">{completedDaysThisMonth} / {totalDaysThisMonth} feitos</Text>
                                                </View>

                                                <View className="flex-row pl-32">
                                                    {currentMonthDaysStrings.map((dayStr, i) => {
                                                        const isDay = isHabitDay(habit, dayStr);
                                                        const isDone = habit.completedDates?.includes(dayStr);
                                                        const isFuture = dayStr > todayStr;

                                                        return (
                                                            <View key={i} className="w-12 items-center justify-center h-10 border-l border-slate-700/30">
                                                                {!isDay ? (
                                                                    <View className="w-1.5 h-1.5 bg-slate-700 rounded-full" />
                                                                ) : isDone ? (
                                                                    <View className="w-6 h-6 rounded-full bg-orange-500/20 items-center justify-center border border-orange-500/40">
                                                                        <Feather name="check" size={12} color="#fb923c" />
                                                                    </View>
                                                                ) : isFuture ? (
                                                                    <View className="w-6 h-6 rounded-full border border-slate-700 items-center justify-center" />
                                                                ) : (
                                                                    <View className="w-6 h-6 rounded-full bg-slate-700/50 items-center justify-center border border-slate-600">
                                                                        <Feather name="x" size={12} color="#94a3b8" />
                                                                    </View>
                                                                )}
                                                            </View>
                                                        );
                                                    })}
                                                </View>
                                            </View>
                                        );
                                    })}
                                </View>
                            </ScrollView>
                        </View>
                    )}
                </View>
            )}

            {/* Modal de Progresso (Customizado) */}
            <Modal
                animationType="fade"
                transparent={true}
                visible={progressModalVisible}
                onRequestClose={() => setProgressModalVisible(false)}
            >
                <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} className="flex-1 bg-black/60 items-center justify-center">
                    {(() => {
                        const h = habits.find(x => x.id === progressHabitId);
                        if (!h) return null;

                        const tplId = h.templateId;
                        const currentProgress = h.goalProgress?.[selectedDateStr] || 0;
                        const goal = h.goalValue || 1;
                        const percentage = Math.min(100, Math.round((currentProgress / goal) * 100));

                        const commonProps = {
                            h, currentProgress, goal, percentage, progressInputValue, setProgressInputValue, handleSaveProgress, setProgressModalVisible
                        };

                        // Modelo Água
                        if (tplId === 'water') {
                            return <WaterProgressModalComponent {...commonProps} />;
                        }

                        // Modelo Leitura
                        if (tplId === 'read') {
                            const readTheme = {
                                borderColor: 'border-indigo-500/30',
                                shadowColor: 'shadow-indigo-500/20',
                                name: 'book-open',
                                colorHex: '#818cf8',
                                bgClass: 'bg-indigo-500',
                                bgClassAlt: 'bg-indigo-600',
                                textColor: 'text-indigo-400',
                                quickOptions: [1, 5, 10, 20],
                                hideUnit: true
                            };
                            return <BarProgressModalComponent {...commonProps} titleTheme="Páginas Lidas" iconTheme={readTheme} />;
                        }

                        // Modelo Corrida
                        if (tplId === 'run') {
                            const runTheme = {
                                borderColor: 'border-orange-500/30',
                                shadowColor: 'shadow-orange-500/20',
                                name: 'activity',
                                colorHex: '#f97316',
                                bgClass: 'bg-orange-500',
                                bgClassAlt: 'bg-orange-600',
                                textColor: 'text-orange-400',
                                quickOptions: [1, 2, 3, 5],
                                hideUnit: false
                            };
                            return <BarProgressModalComponent {...commonProps} titleTheme="Distância de Corrida" iconTheme={runTheme} />;
                        }

                        // Modelo Meditação
                        if (tplId === 'meditation') {
                            return <MeditationProgressModalComponent {...commonProps} />;
                        }

                        // Modelo Padrão Fallback
                        return (
                            <View className="bg-slate-800 p-6 rounded-3xl w-5/6 border border-slate-700">
                                <Text className="text-white text-lg font-bold mb-4">Adicionar Progresso</Text>
                                <Text className="text-slate-400 font-bold mb-6 text-xs">{currentProgress} / {goal} {h.goalUnit}</Text>
                                <TextInput
                                    placeholder="Quantidade (ex: 500, -20...)"
                                    placeholderTextColor="#64748b"
                                    value={progressInputValue}
                                    onChangeText={setProgressInputValue}
                                    keyboardType="numeric"
                                    className="bg-slate-900 border border-slate-700 rounded-xl p-4 text-white font-bold mb-6"
                                    autoFocus
                                />
                                <View className="flex-row">
                                    <TouchableOpacity onPress={() => setProgressModalVisible(false)} className="bg-slate-700 p-3 rounded-xl flex-1 mr-3 items-center">
                                        <Text className="text-white font-bold">Cancelar</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity onPress={() => handleSaveProgress()} className="bg-indigo-600 p-3 rounded-xl flex-1 items-center shadow-lg shadow-indigo-500/30">
                                        <Text className="text-white font-bold">Salvar</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        );
                    })()}
                </KeyboardAvoidingView>
            </Modal>

            {/* Modal de Gerenciar Hábitos */}
            <Modal
                animationType="slide"
                transparent={true}
                visible={showManageModal}
                onRequestClose={() => setShowManageModal(false)}
            >
                <View className="flex-1 bg-black/60 justify-end">
                    <View className="bg-slate-800 h-5/6 rounded-t-3xl border-t border-slate-700 py-6">
                        <View className="flex-row justify-between items-center px-6 mb-6">
                            <Text className="text-white text-xl font-bold">Gerenciar Hábitos</Text>
                            <TouchableOpacity onPress={() => setShowManageModal(false)} className="bg-slate-700 p-2 rounded-full">
                                <Feather name="x" size={20} color="#e2e8f0" />
                            </TouchableOpacity>
                        </View>
                        <ScrollView className="flex-1 px-6">
                            {habits.length === 0 ? (
                                <Text className="text-slate-400 text-center mt-10">Nenhum hábito criado ainda.</Text>
                            ) : (
                                habits.map(habit => (
                                    <TouchableOpacity
                                        key={habit.id}
                                        onPress={() => {
                                            setShowManageModal(false);
                                            openEditModal(habit);
                                        }}
                                        className="flex-row items-center justify-between p-4 bg-slate-900 border border-slate-700 rounded-xl mb-3"
                                    >
                                        <View className="flex-1 mr-3">
                                            <Text className="text-white font-bold text-base mb-1" numberOfLines={1}>{habit.title}</Text>
                                            <Text className="text-slate-500 text-xs font-medium">
                                                {habit.isGoal ? `Meta: ${habit.goalValue} ${habit.goalUnit}` : 'Hábito Simples'}
                                            </Text>
                                        </View>
                                        <View className="bg-slate-800 p-2 rounded-lg border border-slate-700">
                                            <Feather name="edit-2" size={16} color="#818cf8" />
                                        </View>
                                    </TouchableOpacity>
                                ))
                            )}
                        </ScrollView>
                    </View>
                </View>
            </Modal>

            {/* Modal de Criar Novo Hábito */}
            <Modal
                animationType="slide"
                transparent={true}
                visible={modalVisible}
                onRequestClose={() => setModalVisible(false)}
            >
                <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} className="flex-1 justify-end">
                    <TouchableOpacity
                        className="flex-1 bg-black/60"
                        activeOpacity={1}
                        onPress={() => setModalVisible(false)}
                    />
                    <View className="bg-slate-800 p-6 rounded-t-3xl border-t border-slate-700">
                        <View className="flex-row justify-between items-center mb-6">
                            <Text className="text-white text-xl font-bold">{isEditing ? 'Editar Hábito' : 'Configurar Hábito'}</Text>
                            <TouchableOpacity onPress={() => setModalVisible(false)} className="bg-slate-700 p-2 rounded-full">
                                <Feather name="x" size={20} color="#e2e8f0" />
                            </TouchableOpacity>
                        </View>

                        <Text className="text-slate-400 text-[10px] font-bold uppercase mb-2 ml-1 tracking-wider">Nome do Hábito</Text>
                        <TextInput
                            placeholder="Ex: Treino de Força, Beber Água..."
                            placeholderTextColor="#64748b"
                            value={newTitle}
                            onChangeText={setNewTitle}
                            className="bg-slate-900 text-white p-4 rounded-xl text-base mb-6 border border-slate-700 focus:border-indigo-500"
                            autoFocus
                        />

                        <Text className="text-slate-400 text-[10px] font-bold uppercase mb-2 ml-1 tracking-wider">Frequência</Text>
                        <View className="flex-row mb-5 bg-slate-900 rounded-xl p-1 border border-slate-700">
                            <TouchableOpacity
                                onPress={() => setNewConfigType('daily')}
                                className={`flex-1 py-3 items-center rounded-lg ${newConfigType === 'daily' ? 'bg-indigo-600' : 'bg-transparent'}`}
                            >
                                <Text className={`font-bold text-sm ${newConfigType === 'daily' ? 'text-white' : 'text-slate-400'}`}>Todos os dias</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={() => setNewConfigType('specific_days')}
                                className={`flex-1 py-3 items-center rounded-lg ${newConfigType === 'specific_days' ? 'bg-indigo-600' : 'bg-transparent'}`}
                            >
                                <Text className={`font-bold text-sm ${newConfigType === 'specific_days' ? 'text-white' : 'text-slate-400'}`}>Dias da semana</Text>
                            </TouchableOpacity>
                        </View>

                        {newConfigType === 'specific_days' && (
                            <View className="flex-row justify-between mb-6">
                                {WEEK_DAYS.map((day, idx) => (
                                    <TouchableOpacity
                                        key={idx}
                                        onPress={() => toggleNewDay(idx)}
                                        className={`w-11 h-11 rounded-full items-center justify-center border ${newSelectedDays.includes(idx) ? 'bg-indigo-500 border-indigo-400' : 'bg-slate-900 border-slate-700'
                                            }`}
                                    >
                                        <Text className={`text-xs font-bold ${newSelectedDays.includes(idx) ? 'text-white' : 'text-slate-400'}`}>{day.substring(0, 3)}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        )}

                        <TouchableOpacity
                            onPress={() => setIsGoal(!isGoal)}
                            activeOpacity={0.8}
                            className="flex-row items-center bg-slate-900 p-4 border border-slate-700 rounded-xl mb-6"
                        >
                            <View className={`w-5 h-5 rounded-md border items-center justify-center mr-3 ${isGoal ? 'bg-indigo-500 border-indigo-500' : 'border-slate-500 bg-transparent'}`}>
                                {isGoal && <Feather name="check" size={14} color="white" />}
                            </View>
                            <Text className="text-white font-bold">Definir Meta de Verificação</Text>
                        </TouchableOpacity>

                        {isGoal && (
                            <View className="flex-row mb-6 space-x-3">
                                <View className="flex-1 mr-3">
                                    <Text className="text-slate-400 text-[10px] font-bold uppercase mb-2 ml-1 tracking-wider">Meta (Numérica)</Text>
                                    <TextInput
                                        placeholder="Ex: 2000"
                                        placeholderTextColor="#64748b"
                                        keyboardType="numeric"
                                        value={goalValue}
                                        onChangeText={setGoalValue}
                                        className="bg-slate-900 text-white p-4 rounded-xl text-base border border-slate-700 focus:border-indigo-500"
                                    />
                                </View>
                                <View className="flex-1">
                                    <Text className="text-slate-400 text-[10px] font-bold uppercase mb-2 ml-1 tracking-wider">Unidade</Text>
                                    <TextInput
                                        placeholder="Ex: ml, copos"
                                        placeholderTextColor="#64748b"
                                        value={goalUnit}
                                        onChangeText={setGoalUnit}
                                        className="bg-slate-900 text-white p-4 rounded-xl text-base border border-slate-700 focus:border-indigo-500"
                                    />
                                </View>
                            </View>
                        )}

                        <Text className="text-slate-400 text-[10px] font-bold uppercase mb-2 ml-1 tracking-wider">Horário (Opcional)</Text>
                        {Platform.OS === 'ios' ? (
                            <View className="bg-slate-900 border border-slate-700 rounded-xl mb-8 p-3 flex-row items-center justify-between">
                                <Text className="text-slate-300 text-base ml-2">{newTime || "Sem horário fixo"}</Text>
                                <DateTimePicker
                                    value={tempTimeContent}
                                    mode="time"
                                    display="default"
                                    themeVariant="dark"
                                    onChange={(e, d) => {
                                        if (d) {
                                            setTempTimeContent(d);
                                            const h = String(d.getHours()).padStart(2, '0');
                                            const m = String(d.getMinutes()).padStart(2, '0');
                                            setNewTime(`${h}:${m}`);
                                        }
                                    }}
                                    style={{ width: 100 }}
                                />
                            </View>
                        ) : (
                            <TouchableOpacity
                                onPress={() => setShowTimePicker(true)}
                                className="bg-slate-900 p-4 rounded-xl flex-row items-center justify-between border border-slate-700 mb-8"
                            >
                                <Text className={newTime ? "text-white font-bold" : "text-slate-500"}>
                                    {newTime || "Sem horário fixo"}
                                </Text>
                                <Feather name="clock" size={20} color="#818cf8" />
                            </TouchableOpacity>
                        )}

                        {showTimePicker && Platform.OS === 'android' && (
                            <DateTimePicker
                                value={tempTimeContent}
                                mode="time"
                                is24Hour={true}
                                display="default"
                                onChange={(e, d) => {
                                    setShowTimePicker(false);
                                    if (d) {
                                        setTempTimeContent(d);
                                        const h = String(d.getHours()).padStart(2, '0');
                                        const m = String(d.getMinutes()).padStart(2, '0');
                                        setNewTime(`${h}:${m}`);
                                    }
                                }}
                            />
                        )}

                        <View className="flex-row space-x-3">
                            {isEditing && (
                                <TouchableOpacity
                                    onPress={() => editingHabitId && handleDeleteHabit(editingHabitId)}
                                    className="bg-rose-500/20 border border-rose-500/50 p-4 rounded-xl items-center justify-center flex-1 mr-3"
                                >
                                    <View className="flex-row items-center">
                                        <Feather name="trash-2" size={18} color="#f43f5e" />
                                        <Text className="text-rose-500 font-bold ml-2">Excluir</Text>
                                    </View>
                                </TouchableOpacity>
                            )}

                            <TouchableOpacity
                                onPress={handleSaveHabit}
                                className={`bg-indigo-500 p-4 rounded-xl items-center shadow-lg shadow-indigo-500/30 ${isEditing ? 'flex-[2]' : 'flex-1'}`}
                            >
                                <Text className="text-white font-extrabold text-lg">{isEditing ? 'Salvar Alterações' : 'Salvar Hábito'}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* Templates Modal */}
            <Modal visible={templatesModalVisible} animationType="slide" presentationStyle="formSheet" transparent={false}>
                <View className="flex-1 bg-slate-900 pt-6">
                    <View className="flex-row items-center justify-between px-6 mb-6 mt-4">
                        <Text className="text-white text-2xl font-black">Criação Rápida</Text>
                        <TouchableOpacity onPress={() => setTemplatesModalVisible(false)} className="bg-slate-800 p-2.5 rounded-full">
                            <Feather name="x" size={20} color="#94a3b8" />
                        </TouchableOpacity>
                    </View>

                    <ScrollView className="px-6 flex-1">
                        <Text className="text-slate-400 font-bold mb-4 uppercase tracking-wider text-xs">Modelos Populares</Text>

                        <View className="flex-row flex-wrap justify-between">
                            {HABIT_TEMPLATES.map((tpl) => (
                                <TouchableOpacity
                                    key={tpl.id}
                                    activeOpacity={0.8}
                                    onPress={() => {
                                        setIsEditing(false);
                                        setEditingHabitId(null);
                                        setNewTitle(tpl.title);
                                        setNewTemplateId(tpl.id);
                                        setNewConfigType(tpl.configType as any);
                                        setNewSelectedDays(tpl.selectedDays || []);
                                        setNewTime('');
                                        setIsGoal(tpl.isGoal);
                                        setGoalValue(tpl.goalValue || '');
                                        setGoalUnit(tpl.goalUnit || '');
                                        setTemplatesModalVisible(false);
                                        setModalVisible(true);
                                    }}
                                    className="bg-slate-800 border border-slate-700/50 p-4 rounded-xl mb-4 w-[48%]"
                                >
                                    <View className={`${tpl.color} w-10 h-10 rounded-full items-center justify-center mb-3 shadow-lg object-contain`}>
                                        <Feather name={tpl.icon as any} size={20} color="white" />
                                    </View>
                                    <Text className="text-white font-bold text-base mb-1">{tpl.title}</Text>
                                    <Text className="text-slate-400 text-xs leading-4">{tpl.desc}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        <View className="mb-14 mt-2">
                            <Text className="text-slate-400 font-bold mb-4 uppercase tracking-wider text-xs">Ou comece do zero</Text>
                            <TouchableOpacity
                                onPress={() => {
                                    setTemplatesModalVisible(false);
                                    openCreateModal();
                                }}
                                activeOpacity={0.8}
                                className="bg-indigo-600 border border-indigo-500/50 p-5 rounded-2xl flex-row items-center shadow-lg shadow-indigo-500/20"
                            >
                                <View className="bg-indigo-500/50 w-12 h-12 rounded-full items-center justify-center mr-4">
                                    <Feather name="plus" size={24} color="white" />
                                </View>
                                <View className="flex-1">
                                    <Text className="text-white font-bold text-lg mb-1">Hábito Personalizado</Text>
                                    <Text className="text-indigo-200 text-xs leading-4">Crie seu próprio hábito com regras específicas e do zero</Text>
                                </View>
                            </TouchableOpacity>
                        </View>
                    </ScrollView>
                </View>
            </Modal>
        </View>
    );
}
