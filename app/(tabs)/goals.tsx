import { Feather } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import {
    addDoc,
    collection,
    deleteDoc,
    doc,
    onSnapshot,
    query,
    updateDoc,
    where,
} from 'firebase/firestore';
import React, { useEffect, useMemo, useState } from 'react';
import {
    Alert,
    KeyboardAvoidingView,
    Modal,
    Platform,
    ScrollView,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { auth, db } from '../../firebaseConfig';

// ── Types ────────────────────────────────────────────────────────────────────
interface Goal {
    id: string;
    userId: string;
    groupId: string;
    name: string;
    description: string;
    startDate: string;
    deadline: string;
    hasProgress: boolean;
    progress: number;
    progressTotal: number;
    progressUnit: string;
    completed: boolean;
    completedAt: string;
    createdAt: string;
}

interface GoalGroup {
    id: string;
    userId: string;
    name: string;
    createdAt: string;
}

// ── Helpers ──────────────────────────────────────────────────────────────────
const MONTHS_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function getLocalYYYYMMDD(date: Date) {
    const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return d.toISOString().split('T')[0];
}

function formatDate(dateStr: string) {
    if (!dateStr) return '';
    const p = dateStr.split('-');
    return p[2] + ' ' + MONTHS_PT[parseInt(p[1]) - 1] + ' ' + p[0];
}

function daysRemaining(deadline: string) {
    if (!deadline) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dl = new Date(deadline + 'T00:00:00');
    const diff = Math.ceil((dl.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    return diff;
}

// ── Componente Principal ─────────────────────────────────────────────────────
export default function GoalsScreen() {
    const user = auth.currentUser;
    const [groups, setGroups] = useState<GoalGroup[]>([]);
    const [goals, setGoals] = useState<Goal[]>([]);

    // Accordion
    const [expandedGroupId, setExpandedGroupId] = useState<string | null>(null);
    const [addingToGroup, setAddingToGroup] = useState<GoalGroup | null>(null);

    // Modals
    const [groupModalVisible, setGroupModalVisible] = useState(false);
    const [goalModalVisible, setGoalModalVisible] = useState(false);
    const [editingGroup, setEditingGroup] = useState<GoalGroup | null>(null);
    const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
    const [progressModalVisible, setProgressModalVisible] = useState(false);
    const [progressGoal, setProgressGoal] = useState<Goal | null>(null);
    const [progressInputValue, setProgressInputValue] = useState('');

    // Group form
    const [groupName, setGroupName] = useState('');

    // Goal form
    const [goalName, setGoalName] = useState('');
    const [goalDescription, setGoalDescription] = useState('');
    const [goalStartDate, setGoalStartDate] = useState(new Date());
    const [goalDeadline, setGoalDeadline] = useState<Date | null>(null);
    const [hasDeadline, setHasDeadline] = useState(false);
    const [hasProgress, setHasProgress] = useState(false);
    const [goalProgressTotal, setGoalProgressTotal] = useState('');
    const [goalProgressUnit, setGoalProgressUnit] = useState('');
    const [showStartPicker, setShowStartPicker] = useState(false);
    const [showDeadlinePicker, setShowDeadlinePicker] = useState(false);

    // ── Data Loading ─────────────────────────────────────────────────────────
    useEffect(() => {
        if (!user) return;
        const gQ = query(collection(db, 'goalGroups'), where('userId', '==', user.uid));
        const unsub1 = onSnapshot(gQ, (snap) => {
            const g: GoalGroup[] = [];
            snap.forEach(d => g.push({ id: d.id, ...d.data() } as GoalGroup));
            g.sort((a, b) => b.name.localeCompare(a.name));
            setGroups(g);
        });

        const glQ = query(collection(db, 'goals'), where('userId', '==', user.uid));
        const unsub2 = onSnapshot(glQ, (snap) => {
            const gl: Goal[] = [];
            snap.forEach(d => gl.push({ id: d.id, ...d.data() } as Goal));
            setGoals(gl);
        });

        return () => { unsub1(); unsub2(); };
    }, [user]);

    // ── Computed ─────────────────────────────────────────────────────────────
    const totalStars = useMemo(() => goals.filter(g => g.completed).length, [goals]);
    const totalGoals = goals.length;
    const pendingCount = goals.filter(g => !g.completed).length;
    const completionRate = totalGoals > 0 ? Math.round((totalStars / totalGoals) * 100) : 0;

    const getGroupGoals = (groupId: string) => {
        return goals
            .filter(g => g.groupId === groupId)
            .sort((a, b) => {
                if (a.completed !== b.completed) return a.completed ? 1 : -1;
                return (b.createdAt || '').localeCompare(a.createdAt || '');
            });
    };

    // ── Group CRUD ───────────────────────────────────────────────────────────
    const openGroupModal = (group?: GoalGroup) => {
        if (group) {
            setEditingGroup(group);
            setGroupName(group.name);
        } else {
            setEditingGroup(null);
            setGroupName('');
        }
        setGroupModalVisible(true);
    };

    const handleSaveGroup = async () => {
        if (!user || !groupName.trim()) return;
        try {
            if (editingGroup) {
                await updateDoc(doc(db, 'goalGroups', editingGroup.id), { name: groupName.trim() });
            } else {
                await addDoc(collection(db, 'goalGroups'), {
                    userId: user.uid,
                    name: groupName.trim(),
                    createdAt: getLocalYYYYMMDD(new Date()),
                });
            }
            setGroupModalVisible(false);
            setGroupName('');
            setEditingGroup(null);
        } catch (e) {
            Alert.alert('Erro', 'Não foi possível salvar o grupo.');
        }
    };

    const handleDeleteGroup = (group: GoalGroup) => {
        const groupGoalCount = goals.filter(g => g.groupId === group.id).length;
        Alert.alert(
            'Excluir grupo',
            `Deseja excluir "${group.name}"${groupGoalCount > 0 ? ` e suas ${groupGoalCount} metas` : ''}?`,
            [
                { text: 'Cancelar', style: 'cancel' },
                {
                    text: 'Excluir', style: 'destructive', onPress: async () => {
                        try {
                            const gls = goals.filter(g => g.groupId === group.id);
                            for (const gl of gls) {
                                await deleteDoc(doc(db, 'goals', gl.id));
                            }
                            await deleteDoc(doc(db, 'goalGroups', group.id));
                            if (expandedGroupId === group.id) setExpandedGroupId(null);
                        } catch (e) {
                            Alert.alert('Erro', 'Não foi possível excluir.');
                        }
                    }
                }
            ]
        );
    };

    // ── Goal CRUD ────────────────────────────────────────────────────────────
    const openGoalModal = (goal?: Goal, group?: GoalGroup) => {
        if (goal) {
            setEditingGoal(goal);
            setGoalName(goal.name);
            setGoalDescription(goal.description || '');
            setGoalStartDate(new Date(goal.startDate + 'T12:00:00'));
            setHasDeadline(!!goal.deadline);
            setGoalDeadline(goal.deadline ? new Date(goal.deadline + 'T12:00:00') : null);
            setHasProgress(goal.hasProgress || false);
            setGoalProgressTotal(goal.progressTotal ? String(goal.progressTotal) : '');
            setGoalProgressUnit(goal.progressUnit || '');
            const g = groups.find(gr => gr.id === goal.groupId);
            if (g) setAddingToGroup(g);
        } else {
            setEditingGoal(null);
            setGoalName('');
            setGoalDescription('');
            setGoalStartDate(new Date());
            setHasDeadline(false);
            setGoalDeadline(null);
            setHasProgress(false);
            setGoalProgressTotal('');
            setGoalProgressUnit('');
            if (group) setAddingToGroup(group);
        }
        setGoalModalVisible(true);
    };

    const handleSaveGoal = async () => {
        if (!user || !addingToGroup || !goalName.trim()) return;
        const data: any = {
            userId: user.uid,
            groupId: addingToGroup.id,
            name: goalName.trim(),
            description: goalDescription.trim(),
            startDate: getLocalYYYYMMDD(goalStartDate),
            deadline: hasDeadline && goalDeadline ? getLocalYYYYMMDD(goalDeadline) : '',
            hasProgress,
            progressTotal: hasProgress ? parseFloat(goalProgressTotal.replace(',', '.')) || 0 : 0,
            progressUnit: hasProgress ? goalProgressUnit.trim() : '',
        };
        try {
            if (editingGoal) {
                await updateDoc(doc(db, 'goals', editingGoal.id), data);
            } else {
                data.progress = 0;
                data.completed = false;
                data.completedAt = '';
                data.createdAt = getLocalYYYYMMDD(new Date());
                await addDoc(collection(db, 'goals'), data);
            }
            setGoalModalVisible(false);
        } catch (e) {
            Alert.alert('Erro', 'Não foi possível salvar a meta.');
        }
    };

    const handleDeleteGoal = (goal: Goal) => {
        Alert.alert('Excluir meta', `Deseja excluir "${goal.name}"?`, [
            { text: 'Cancelar', style: 'cancel' },
            {
                text: 'Excluir', style: 'destructive', onPress: async () => {
                    try {
                        await deleteDoc(doc(db, 'goals', goal.id));
                    } catch (e) {
                        Alert.alert('Erro', 'Não foi possível excluir.');
                    }
                }
            }
        ]);
    };

    const handleToggleComplete = async (goal: Goal) => {
        try {
            if (goal.completed) {
                await updateDoc(doc(db, 'goals', goal.id), { completed: false, completedAt: '' });
            } else {
                if (goal.hasProgress && goal.progress < goal.progressTotal) {
                    Alert.alert('Atenção', 'O progresso ainda não foi alcançado. Deseja concluir mesmo assim?', [
                        { text: 'Cancelar', style: 'cancel' },
                        {
                            text: 'Concluir', onPress: async () => {
                                await updateDoc(doc(db, 'goals', goal.id), {
                                    completed: true,
                                    completedAt: getLocalYYYYMMDD(new Date()),
                                    progress: goal.progressTotal,
                                });
                            }
                        }
                    ]);
                    return;
                }
                await updateDoc(doc(db, 'goals', goal.id), {
                    completed: true,
                    completedAt: getLocalYYYYMMDD(new Date()),
                });
            }
        } catch (e) {
            Alert.alert('Erro', 'Não foi possível atualizar.');
        }
    };

    // ── Progress ─────────────────────────────────────────────────────────────
    const openProgressModal = (goal: Goal) => {
        setProgressGoal(goal);
        setProgressInputValue('');
        setProgressModalVisible(true);
    };

    const handleSaveProgress = async (directVal?: number) => {
        if (!progressGoal) return;
        let valToAdd = 0;
        if (directVal !== undefined) {
            valToAdd = directVal;
        } else {
            if (!progressInputValue) return;
            valToAdd = parseFloat(progressInputValue.replace(',', '.'));
            if (isNaN(valToAdd)) {
                Alert.alert('Aviso', 'Digite um valor numérico válido.');
                return;
            }
        }
        const newProgress = Math.max(0, Math.min(progressGoal.progressTotal, (progressGoal.progress || 0) + valToAdd));
        const updates: any = { progress: newProgress };

        if (newProgress >= progressGoal.progressTotal && !progressGoal.completed) {
            updates.completed = true;
            updates.completedAt = getLocalYYYYMMDD(new Date());
        }

        try {
            await updateDoc(doc(db, 'goals', progressGoal.id), updates);
            setProgressModalVisible(false);
        } catch (e) {
            Alert.alert('Erro', 'Não foi possível atualizar o progresso.');
        }
    };

    // ── Render: Stats Card (Books pattern) ──────────────────────────────────
    const renderStatsRow = () => (
        <View className="mx-6 mb-5">
            <View className="bg-slate-800 rounded-3xl p-5 border border-slate-700"
                style={{ shadowColor: '#6366f1', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 12, elevation: 6 }}>
                <View className="flex-row items-center justify-between">
                    <View className="items-center flex-1">
                        <Text className="text-amber-400 text-3xl font-black">{String(totalStars)}</Text>
                        <Text className="text-slate-500 text-[10px] font-bold mt-0.5">{'Estrelas'}</Text>
                    </View>
                    <View className="w-px h-10 bg-slate-700" />
                    <View className="items-center flex-1">
                        <Text className="text-indigo-400 text-3xl font-black">{String(totalGoals)}</Text>
                        <Text className="text-slate-500 text-[10px] font-bold mt-0.5">{'Total'}</Text>
                    </View>
                    <View className="w-px h-10 bg-slate-700" />
                    <View className="items-center flex-1">
                        <Text className="text-cyan-400 text-3xl font-black">{String(pendingCount)}</Text>
                        <Text className="text-slate-500 text-[10px] font-bold mt-0.5">{'Pendentes'}</Text>
                    </View>
                    <View className="w-px h-10 bg-slate-700" />
                    <View className="items-center flex-1">
                        <Text className="text-emerald-400 text-3xl font-black">{String(completionRate) + '%'}</Text>
                        <Text className="text-slate-500 text-[10px] font-bold mt-0.5">{'Conclusão'}</Text>
                    </View>
                </View>
            </View>
        </View>
    );

    // ── Render: Goal Card (Premium) ──────────────────────────────────────────
    const renderGoalCard = (goal: Goal) => {
        const remaining = daysRemaining(goal.deadline);
        const isOverdue = remaining !== null && remaining < 0 && !goal.completed;
        const progressPercent = goal.hasProgress && goal.progressTotal > 0
            ? Math.min(1, (goal.progress || 0) / goal.progressTotal) : 0;

        const statusColor = goal.completed ? '#10b981' : isOverdue ? '#ef4444' : '#6366f1';

        return (
            <View key={goal.id} className="mb-2.5">
                <View className={`bg-slate-800 rounded-2xl border overflow-hidden ${goal.completed ? 'border-emerald-500' : isOverdue ? 'border-red-500' : 'border-slate-700'}`} style={{ borderWidth: 1 }}>
                    <View className="p-4">
                        {/* Top row: check + title + actions */}
                        <View className="flex-row items-start">
                            <TouchableOpacity
                                onPress={() => handleToggleComplete(goal)}
                                className="mt-0.5 mr-3"
                                activeOpacity={0.6}
                            >
                                <View className={`w-6 h-6 rounded-lg border-2 items-center justify-center ${goal.completed ? 'bg-emerald-500 border-emerald-500' : 'border-slate-600'}`}>
                                    {goal.completed && <Feather name="check" size={13} color="#fff" />}
                                </View>
                            </TouchableOpacity>

                            <View className="flex-1">
                                <Text className={`font-bold text-[15px] leading-tight ${goal.completed ? 'text-slate-500 line-through' : 'text-white'}`}>{goal.name}</Text>
                                {goal.description ? (
                                    <Text className="text-slate-500 text-xs mt-1" numberOfLines={2}>{goal.description}</Text>
                                ) : null}
                            </View>

                            <TouchableOpacity
                                onPress={() => {
                                    Alert.alert(goal.name, 'Escolha uma ação', [
                                        { text: 'Cancelar', style: 'cancel' },
                                        { text: 'Editar', onPress: () => openGoalModal(goal) },
                                        { text: 'Excluir', style: 'destructive', onPress: () => handleDeleteGoal(goal) },
                                    ]);
                                }}
                                className="ml-1 p-1"
                            >
                                <Feather name="more-vertical" size={16} color="#64748b" />
                            </TouchableOpacity>
                        </View>

                        {/* Meta info chips */}
                        <View className="flex-row flex-wrap mt-3 ml-9" style={{ gap: 6 }}>
                            <View className="flex-row items-center bg-slate-700 rounded-lg px-2.5 py-1">
                                <Feather name="calendar" size={10} color="#818cf8" />
                                <Text className="text-slate-300 text-[10px] font-semibold ml-1">{formatDate(goal.startDate)}</Text>
                            </View>

                            {goal.deadline ? (
                                <View className={`flex-row items-center rounded-lg px-2.5 py-1 ${isOverdue ? 'bg-red-500/15' : goal.completed ? 'bg-emerald-500/15' : 'bg-slate-700/40'}`}>
                                    <Feather name="flag" size={10} color={isOverdue ? '#ef4444' : goal.completed ? '#10b981' : '#f59e0b'} />
                                    <Text className={`text-[10px] font-semibold ml-1 ${isOverdue ? 'text-red-400' : goal.completed ? 'text-emerald-400' : 'text-slate-300'}`}>
                                        {goal.completed ? 'Concluída'
                                            : isOverdue ? 'Atrasada ' + String(Math.abs(remaining!)) + 'd'
                                                : remaining !== null && remaining <= 7 ? String(remaining) + 'd restantes'
                                                    : formatDate(goal.deadline)}
                                    </Text>
                                </View>
                            ) : null}

                            {goal.completed && (
                                <View className="flex-row items-center bg-amber-900 rounded-lg px-2.5 py-1">
                                    <Text style={{ fontSize: 9 }}>⭐</Text>
                                    <Text className="text-amber-400 text-[10px] font-semibold ml-1">Estrela conquistada</Text>
                                </View>
                            )}
                        </View>

                        {/* Countdown timer */}
                        {goal.deadline && !goal.completed && (() => {
                            const now = new Date();
                            const deadlineDate = new Date(goal.deadline + 'T23:59:59');
                            const diffMs = deadlineDate.getTime() - now.getTime();

                            if (diffMs > 0) {
                                const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
                                const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
                                const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
                                const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

                                const parts: string[] = [];
                                if (days > 0) parts.push(String(days) + (days === 1 ? ' dia' : ' dias'));
                                if (hours > 0) parts.push(String(hours) + (hours === 1 ? ' hora' : ' horas'));
                                if (minutes > 0) parts.push(String(minutes) + (minutes === 1 ? ' minuto' : ' minutos'));

                                const timeStr = parts.length > 2
                                    ? parts.slice(0, -1).join(', ') + ' e ' + parts[parts.length - 1]
                                    : parts.join(' e ');

                                return (
                                    <View className="mt-3 ml-9 rounded-xl px-3 py-2.5 border" style={{ backgroundColor: 'rgba(245,158,11,0.1)', borderColor: 'rgba(245,158,11,0.15)' }}>
                                        <View className="flex-row items-center">
                                            <Feather name="clock" size={11} color="#f59e0b" />
                                            <Text className="text-amber-300 text-[10px] font-bold ml-1.5 flex-1">
                                                {timeStr}
                                            </Text>
                                        </View>
                                        <Text className="text-amber-500/50 text-[9px] font-semibold mt-0.5 ml-4">
                                            {'≈ ' + String(totalHours.toLocaleString()) + ' horas restantes'}
                                        </Text>
                                    </View>
                                );
                            } else {
                                const overMs = Math.abs(diffMs);
                                const overDays = Math.floor(overMs / (1000 * 60 * 60 * 24));
                                const overHours = Math.floor((overMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
                                return (
                                    <View className="mt-3 ml-9 rounded-xl px-3 py-2.5 border" style={{ backgroundColor: 'rgba(239,68,68,0.1)', borderColor: 'rgba(239,68,68,0.15)' }}>
                                        <View className="flex-row items-center">
                                            <Feather name="alert-circle" size={11} color="#ef4444" />
                                            <Text className="text-red-400 text-[10px] font-bold ml-1.5">
                                                {'Atrasada há ' + (overDays > 0 ? String(overDays) + 'd ' : '') + String(overHours) + 'h'}
                                            </Text>
                                        </View>
                                    </View>
                                );
                            }
                        })()}

                        {/* Progress bar */}
                        {goal.hasProgress && goal.progressTotal > 0 && (
                            <TouchableOpacity
                                activeOpacity={goal.completed ? 1 : 0.7}
                                onPress={() => !goal.completed && openProgressModal(goal)}
                                className="mt-3 ml-9"
                            >
                                <View className="flex-row justify-between mb-1.5">
                                    <Text className="text-slate-400 text-[10px] font-semibold">
                                        {String(Math.round(goal.progress || 0)) + ' / ' + String(goal.progressTotal) + ' ' + (goal.progressUnit || '')}
                                    </Text>
                                    <Text className="text-slate-400 text-[10px] font-semibold">{String(Math.round(progressPercent * 100)) + '%'}</Text>
                                </View>
                                <View className="h-2 bg-slate-700 rounded-full overflow-hidden">
                                    <View className={`h-full rounded-full ${goal.completed ? 'bg-emerald-500' : 'bg-indigo-500'}`}
                                        style={{ width: `${progressPercent * 100}%` }} />
                                </View>
                            </TouchableOpacity>
                        )}
                    </View>

                    {/* Bottom status indicator line */}
                    <View className="h-0.5" style={{ backgroundColor: statusColor, opacity: 0.5 }} />
                </View>
            </View>
        );
    };

    // ── Render: Groups Accordion (Premium) ───────────────────────────────────
    const renderGroupsAccordion = () => (
        <View className="px-6" style={{ gap: 12 }}>
            {groups.length === 0 ? (
                <View className="items-center py-20">
                    <View className="w-20 h-20 rounded-3xl bg-slate-800 items-center justify-center mb-5 border border-slate-700">
                        <Feather name="target" size={36} color="#475569" />
                    </View>
                    <Text className="text-slate-400 font-bold text-base mb-2">Nenhum grupo criado</Text>
                    <Text className="text-slate-600 text-sm text-center px-12 leading-relaxed">
                        Crie um grupo para organizar suas metas, por exemplo "2026" ou "Carreira"
                    </Text>
                </View>
            ) : (
                groups.map(group => {
                    const gGoals = getGroupGoals(group.id);
                    const completed = gGoals.filter(g => g.completed).length;
                    const total = gGoals.length;
                    const progress = total > 0 ? completed / total : 0;
                    const isExpanded = expandedGroupId === group.id;
                    const pendingGoals = gGoals.filter(g => !g.completed);
                    const completedGoals = gGoals.filter(g => g.completed);

                    return (
                        <View key={group.id} className={`bg-slate-800 rounded-2xl border overflow-hidden ${isExpanded ? 'border-indigo-500' : 'border-slate-700'}`}
                            style={isExpanded ? { shadowColor: '#6366f1', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 12, elevation: 4 } : {}}>
                            {/* Group Header */}
                            <TouchableOpacity
                                activeOpacity={0.7}
                                onPress={() => setExpandedGroupId(isExpanded ? null : group.id)}
                                onLongPress={() => {
                                    Alert.alert(group.name, 'Escolha uma ação', [
                                        { text: 'Cancelar', style: 'cancel' },
                                        { text: 'Editar', onPress: () => openGroupModal(group) },
                                        { text: 'Excluir', style: 'destructive', onPress: () => handleDeleteGroup(group) },
                                    ]);
                                }}
                                className="p-4"
                            >
                                <View className="flex-row items-center">
                                    <View className={`w-11 h-11 rounded-xl items-center justify-center mr-3 ${isExpanded ? 'bg-indigo-500/25' : 'bg-indigo-500/10'}`}>
                                        <Feather name="folder" size={18} color={isExpanded ? '#818cf8' : '#6366f1'} />
                                    </View>
                                    <View className="flex-1">
                                        <Text className="text-white font-bold text-base">{group.name}</Text>
                                        <View className="flex-row items-center mt-1">
                                            <Text className="text-slate-500 text-xs font-medium">
                                                {total === 0 ? 'Nenhuma meta' : String(completed) + ' de ' + String(total) + ' concluídas'}
                                            </Text>
                                            {total > 0 && (
                                                <View className="flex-row items-center ml-3">
                                                    <View className="w-12 h-1.5 bg-slate-700 rounded-full overflow-hidden">
                                                        <View className="h-full rounded-full bg-indigo-500"
                                                            style={{ width: `${progress * 100}%` }} />
                                                    </View>
                                                    <Text className="text-indigo-400 text-[10px] font-bold ml-1.5">{String(Math.round(progress * 100)) + '%'}</Text>
                                                </View>
                                            )}
                                        </View>
                                    </View>
                                    <View className={`w-8 h-8 rounded-lg items-center justify-center ${isExpanded ? 'bg-indigo-500/20' : 'bg-slate-700/30'}`}>
                                        <Feather name={isExpanded ? 'chevron-up' : 'chevron-down'} size={16} color={isExpanded ? '#818cf8' : '#64748b'} />
                                    </View>
                                </View>
                            </TouchableOpacity>

                            {/* Expanded Goals */}
                            {isExpanded && (
                                <View className="px-4 pb-4">
                                    <View className="h-px bg-slate-700 mb-3" />

                                    {gGoals.length === 0 ? (
                                        <View className="items-center py-8">
                                            <Feather name="inbox" size={24} color="#475569" />
                                            <Text className="text-slate-500 text-sm font-medium mt-2">Nenhuma meta neste grupo</Text>
                                        </View>
                                    ) : (
                                        <>
                                            {pendingGoals.map(renderGoalCard)}
                                            {completedGoals.length > 0 && pendingGoals.length > 0 && (
                                                <View className="flex-row items-center my-2">
                                                    <View className="flex-1 h-px bg-slate-700/30" />
                                                    <View className="flex-row items-center mx-3 px-3 py-1 rounded-full" style={{ backgroundColor: 'rgba(16,185,129,0.1)' }}>
                                                        <Feather name="check-circle" size={10} color="#34d399" />
                                                        <Text className="text-emerald-400 text-[10px] font-bold ml-1">Concluídas</Text>
                                                    </View>
                                                    <View className="flex-1 h-px bg-slate-700/30" />
                                                </View>
                                            )}
                                            {completedGoals.map(renderGoalCard)}
                                        </>
                                    )}

                                    {/* Add goal button */}
                                    <TouchableOpacity
                                        onPress={() => openGoalModal(undefined, group)}
                                        className="flex-row items-center justify-center py-3 rounded-xl border border-dashed border-slate-700 mt-1"
                                        activeOpacity={0.7}
                                    >
                                        <View className="w-6 h-6 rounded-lg bg-indigo-500/15 items-center justify-center mr-2">
                                            <Feather name="plus" size={12} color="#818cf8" />
                                        </View>
                                        <Text className="text-slate-400 font-semibold text-xs">Adicionar meta</Text>
                                    </TouchableOpacity>
                                </View>
                            )}
                        </View>
                    );
                })
            )}
        </View>
    );

    // ── MAIN RETURN ──────────────────────────────────────────────────────────
    return (
        <View className="flex-1 bg-slate-900">
            {/* ── Header ── */}
            <View className="px-6 pt-16 pb-4">
                <View className="flex-row justify-between items-start">
                    <View>
                        <Text className="text-white text-3xl font-extrabold mb-1">Metas</Text>
                        <Text className="text-slate-400">Defina e conquiste seus objetivos</Text>
                    </View>
                    <TouchableOpacity onPress={() => openGroupModal()} className="bg-indigo-500 rounded-2xl w-12 h-12 flex items-center justify-center" style={{ elevation: 4 }}>
                        <Feather name="plus" size={24} color="white" />
                    </TouchableOpacity>
                </View>
            </View>

            <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
                {/* Stats cards */}
                {renderStatsRow()}

                {/* Groups accordion */}
                {renderGroupsAccordion()}

                <View className="h-28" />
            </ScrollView>

            {/* ═══ Group Modal ═══ */}
            <Modal visible={groupModalVisible} animationType="slide" transparent>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0,0,0,0.7)' }}>
                    <View className="bg-slate-800 rounded-t-3xl pt-6 px-6 pb-10 border-t border-slate-700">
                        <View className="flex-row justify-between items-center mb-6">
                            <Text className="text-white text-xl font-extrabold">{editingGroup ? 'Editar Grupo' : 'Novo Grupo'}</Text>
                            <TouchableOpacity onPress={() => setGroupModalVisible(false)} className="w-9 h-9 rounded-xl bg-slate-700/50 items-center justify-center">
                                <Feather name="x" size={18} color="#94a3b8" />
                            </TouchableOpacity>
                        </View>

                        <Text className="text-slate-400 text-[11px] font-bold uppercase tracking-wider mb-2">Nome do Grupo</Text>
                        <TextInput
                            value={groupName}
                            onChangeText={setGroupName}
                            placeholder="Ex: 2026, Carreira, Saúde..."
                            placeholderTextColor="#475569"
                            className="bg-slate-900 text-white rounded-xl px-4 py-3.5 text-base font-semibold border border-slate-700 mb-6"
                        />

                        <TouchableOpacity onPress={handleSaveGroup}
                            className="bg-indigo-500 rounded-xl py-4 items-center"
                            style={{ shadowColor: '#6366f1', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4 }}
                            activeOpacity={0.8}>
                            <Text className="text-white font-extrabold text-base">{editingGroup ? 'Salvar Alterações' : 'Criar Grupo'}</Text>
                        </TouchableOpacity>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* ═══ Goal Modal ═══ */}
            <Modal visible={goalModalVisible} animationType="slide" transparent>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0,0,0,0.7)' }}>
                    <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end' }}>
                        <View className="bg-slate-800 rounded-t-3xl pt-6 px-6 pb-10 border-t border-slate-700">
                            <View className="flex-row justify-between items-center mb-6">
                                <Text className="text-white text-xl font-extrabold">{editingGoal ? 'Editar Meta' : 'Nova Meta'}</Text>
                                <TouchableOpacity onPress={() => setGoalModalVisible(false)} className="w-9 h-9 rounded-xl bg-slate-700/50 items-center justify-center">
                                    <Feather name="x" size={18} color="#94a3b8" />
                                </TouchableOpacity>
                            </View>

                            {/* Name */}
                            <Text className="text-slate-400 text-[11px] font-bold uppercase tracking-wider mb-2">Nome da Meta</Text>
                            <TextInput
                                value={goalName}
                                onChangeText={setGoalName}
                                placeholder="Ex: Ler 12 livros"
                                placeholderTextColor="#475569"
                                className="bg-slate-900 text-white rounded-xl px-4 py-3.5 text-base font-semibold border border-slate-700 mb-4"
                            />

                            {/* Description */}
                            <Text className="text-slate-400 text-[11px] font-bold uppercase tracking-wider mb-2">Descrição</Text>
                            <TextInput
                                value={goalDescription}
                                onChangeText={setGoalDescription}
                                placeholder="Descreva sua meta..."
                                placeholderTextColor="#475569"
                                multiline
                                numberOfLines={3}
                                className="bg-slate-900 text-white rounded-xl px-4 py-3.5 text-base font-semibold border border-slate-700 mb-4"
                                style={{ minHeight: 80, textAlignVertical: 'top' }}
                            />

                            {/* Start date */}
                            <Text className="text-slate-400 text-[11px] font-bold uppercase tracking-wider mb-2">Data de Início</Text>
                            <TouchableOpacity
                                onPress={() => setShowStartPicker(true)}
                                className="bg-slate-900 rounded-xl px-4 py-3.5 border border-slate-700 mb-4 flex-row items-center"
                            >
                                <View className="w-8 h-8 rounded-lg bg-indigo-500/15 items-center justify-center mr-3">
                                    <Feather name="calendar" size={14} color="#818cf8" />
                                </View>
                                <Text className="text-white font-semibold">{formatDate(getLocalYYYYMMDD(goalStartDate))}</Text>
                            </TouchableOpacity>
                            {showStartPicker && (
                                <DateTimePicker
                                    value={goalStartDate}
                                    mode="date"
                                    onChange={(_, d) => { setShowStartPicker(false); if (d) setGoalStartDate(d); }}
                                />
                            )}

                            {/* Deadline toggle */}
                            <TouchableOpacity
                                onPress={() => {
                                    setHasDeadline(!hasDeadline);
                                    if (!hasDeadline && !goalDeadline) setGoalDeadline(new Date());
                                }}
                                className="flex-row items-center mb-4 bg-slate-900 rounded-xl px-4 py-3 border border-slate-700"
                            >
                                <View className={`w-5 h-5 rounded-md border-2 items-center justify-center mr-3 ${hasDeadline ? 'bg-indigo-500 border-indigo-500' : 'border-slate-600'}`}>
                                    {hasDeadline && <Feather name="check" size={11} color="#fff" />}
                                </View>
                                <Feather name="flag" size={14} color="#f59e0b" />
                                <Text className="text-slate-300 font-semibold text-sm ml-2">Definir prazo final</Text>
                            </TouchableOpacity>

                            {hasDeadline && (
                                <>
                                    <TouchableOpacity
                                        onPress={() => setShowDeadlinePicker(true)}
                                        className="bg-slate-900 rounded-xl px-4 py-3.5 border border-slate-700 mb-4 flex-row items-center"
                                    >
                                        <View className="w-8 h-8 rounded-lg bg-amber-500/15 items-center justify-center mr-3">
                                            <Feather name="flag" size={14} color="#f59e0b" />
                                        </View>
                                        <Text className="text-white font-semibold">{goalDeadline ? formatDate(getLocalYYYYMMDD(goalDeadline)) : 'Selecionar data'}</Text>
                                    </TouchableOpacity>
                                    {showDeadlinePicker && (
                                        <DateTimePicker
                                            value={goalDeadline || new Date()}
                                            mode="date"
                                            onChange={(_, d) => { setShowDeadlinePicker(false); if (d) setGoalDeadline(d); }}
                                        />
                                    )}
                                </>
                            )}

                            {/* Progress toggle */}
                            <TouchableOpacity
                                onPress={() => setHasProgress(!hasProgress)}
                                className="flex-row items-center mb-4 bg-slate-900 rounded-xl px-4 py-3 border border-slate-700"
                            >
                                <View className={`w-5 h-5 rounded-md border-2 items-center justify-center mr-3 ${hasProgress ? 'bg-indigo-500 border-indigo-500' : 'border-slate-600'}`}>
                                    {hasProgress && <Feather name="check" size={11} color="#fff" />}
                                </View>
                                <Feather name="bar-chart-2" size={14} color="#818cf8" />
                                <Text className="text-slate-300 font-semibold text-sm ml-2">Acompanhar progresso numérico</Text>
                            </TouchableOpacity>

                            {hasProgress && (
                                <View className="flex-row mb-4" style={{ gap: 10 }}>
                                    <View className="flex-1">
                                        <Text className="text-slate-400 text-[11px] font-bold uppercase tracking-wider mb-2">Meta numérica</Text>
                                        <TextInput
                                            value={goalProgressTotal}
                                            onChangeText={setGoalProgressTotal}
                                            placeholder="Ex: 12"
                                            placeholderTextColor="#475569"
                                            keyboardType="numeric"
                                            className="bg-slate-900 text-white rounded-xl px-4 py-3.5 text-base font-semibold border border-slate-700"
                                        />
                                    </View>
                                    <View className="flex-1">
                                        <Text className="text-slate-400 text-[11px] font-bold uppercase tracking-wider mb-2">Unidade</Text>
                                        <TextInput
                                            value={goalProgressUnit}
                                            onChangeText={setGoalProgressUnit}
                                            placeholder="Ex: livros"
                                            placeholderTextColor="#475569"
                                            className="bg-slate-900 text-white rounded-xl px-4 py-3.5 text-base font-semibold border border-slate-700"
                                        />
                                    </View>
                                </View>
                            )}

                            <TouchableOpacity onPress={handleSaveGoal}
                                className="bg-indigo-500 rounded-xl py-4 items-center mt-2"
                                style={{ shadowColor: '#6366f1', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4 }}
                                activeOpacity={0.8}>
                                <Text className="text-white font-extrabold text-base">{editingGoal ? 'Salvar Alterações' : 'Criar Meta'}</Text>
                            </TouchableOpacity>
                        </View>
                    </ScrollView>
                </KeyboardAvoidingView>
            </Modal>

            {/* ═══ Progress Modal ═══ */}
            <Modal visible={progressModalVisible} animationType="fade" transparent>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    className="flex-1 justify-center items-center" style={{ backgroundColor: 'rgba(0,0,0,0.7)' }}>
                    <View className="bg-slate-800 rounded-3xl p-6 mx-6 w-80 border border-slate-700"
                        style={{ shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.3, shadowRadius: 16, elevation: 8 }}>
                        <View className="flex-row items-center mb-4">
                            <View className="w-10 h-10 rounded-xl bg-indigo-500/20 items-center justify-center mr-3">
                                <Feather name="trending-up" size={18} color="#818cf8" />
                            </View>
                            <View className="flex-1">
                                <Text className="text-white text-lg font-extrabold">Atualizar Progresso</Text>
                                {progressGoal && (
                                    <Text className="text-slate-500 text-[10px] font-semibold mt-0.5">
                                        {'Atual: ' + String(Math.round(progressGoal.progress || 0)) + ' / ' + String(progressGoal.progressTotal) + ' ' + (progressGoal.progressUnit || '')}
                                    </Text>
                                )}
                            </View>
                        </View>

                        <TextInput
                            value={progressInputValue}
                            onChangeText={setProgressInputValue}
                            placeholder="Adicionar progresso"
                            placeholderTextColor="#475569"
                            keyboardType="numeric"
                            className="bg-slate-900 text-white rounded-xl px-4 py-3.5 text-base font-semibold border border-slate-700 mb-4"
                            autoFocus
                        />

                        {/* Quick buttons */}
                        <View className="flex-row mb-4" style={{ gap: 8 }}>
                            {[1, 5, 10].map(v => (
                                <TouchableOpacity key={v} onPress={() => handleSaveProgress(v)}
                                    className="flex-1 bg-indigo-500/10 border border-indigo-500/20 rounded-xl py-2.5 items-center"
                                    activeOpacity={0.7}>
                                    <Text className="text-indigo-400 font-extrabold text-sm">{'+' + String(v)}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        <View className="flex-row" style={{ gap: 10 }}>
                            <TouchableOpacity onPress={() => setProgressModalVisible(false)}
                                className="flex-1 bg-slate-700/40 border border-slate-700/50 rounded-xl py-3.5 items-center">
                                <Text className="text-slate-400 font-bold">Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => handleSaveProgress()}
                                className="flex-1 bg-indigo-500 rounded-xl py-3.5 items-center"
                                style={{ elevation: 3 }}>
                                <Text className="text-white font-extrabold">Salvar</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>
        </View>
    );
}
