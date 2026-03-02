import { Feather } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Picker } from '@react-native-picker/picker';
import { onAuthStateChanged } from 'firebase/auth';
import {
    addDoc,
    collection,
    deleteDoc,
    doc,
    getDocs,
    onSnapshot,
    query,
    serverTimestamp,
    updateDoc,
    where,
    writeBatch,
} from 'firebase/firestore';
import React, { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Dimensions,
    Modal,
    ScrollView,
    Switch,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { Calendar, LocaleConfig } from 'react-native-calendars';
import { LineChart } from 'react-native-gifted-charts';
import Svg, { Circle, Path } from 'react-native-svg';
import type { Transaction } from '../../components/TransactionsTable';
import TransactionsTable from '../../components/TransactionsTable';
import { auth, db } from '../../firebaseConfig';

LocaleConfig.locales['pt-br'] = {
    monthNames: ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'],
    monthNamesShort: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'],
    dayNames: ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'],
    dayNamesShort: ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
    today: 'Hoje'
};
LocaleConfig.defaultLocale = 'pt-br';

// ── Tipos ────────────────────────────────────────────────────────────────────


interface Pot {
    id: string;
    title: string;
    balance: number;
    goal: number | null;
    color: string;
    userId: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const formatBRL = (val: number, currency: string = 'BRL') => {
    const prefix = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : 'R$';
    return `${prefix} ${val.toFixed(2).replace('.', ',')}`;
};

const formatDateBr = (dateStr: string) => {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-');
    return `${d}/${m}/${y?.substring(2)}`;
};

const getLocalYYYYMMDD = (date: Date) => {
    const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return d.toISOString().split('T')[0];
};

const POT_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];

const EXPENSE_CATEGORIES = [
    'Alimentação', 'Moradia', 'Lazer', 'Transporte', 'Saúde',
    'Educação', 'Compras', 'Assinaturas', 'Pets', 'Dívidas', 'Impostos', 'Outros',
];

const INCOME_CATEGORIES = [
    'Salário', 'Freelance', 'Rendimentos', 'Vendas', 'Precatório', 'Presente', 'Outros',
];

const screenWidth = Dimensions.get('window').width;

// ── Componente Principal ──────────────────────────────────────────────────────

export default function FinanceScreen() {
    // Tab principal
    const [activeTab, setActiveTab] = useState<'dashboard' | 'tables' | 'simulation' | 'pots'>('dashboard');
    const [showFutureInTables, setShowFutureInTables] = useState(false);

    // Dashboard states
    const [isBalanceExpanded, setIsBalanceExpanded] = useState(false);
    const [chartTimeframe, setChartTimeframe] = useState<'day' | 'month' | 'year'>('day');
    const [chartSelectedPoint, setChartSelectedPoint] = useState<number | null>(null);

    // ── Simulação ─────────────────────────────────────────────────────────────
    const [simTitle, setSimTitle] = useState('');
    const [simAmount, setSimAmount] = useState('');
    const [simType, setSimType] = useState<'income' | 'expense'>('expense');
    const [simItems, setSimItems] = useState<{ id: string; title: string; amount: number; type: 'income' | 'expense' }[]>([]);
    const [simSelectedDate, setSimSelectedDate] = useState<string | null>(null);
    const [simSelectedWallet, setSimSelectedWallet] = useState<string>('main'); // 'main' or pot ID
    const [simModalVisible, setSimModalVisible] = useState(false);

    // ── Transações ────────────────────────────────────────────────────────────
    const [transactions, setTransactions] = useState<Transaction[]>([]);
    const [loadingTransactions, setLoadingTransactions] = useState(true);

    // ── Pots (Caixinhas) ──────────────────────────────────────────────────────
    const [pots, setPots] = useState<Pot[]>([]);
    const [loadingPots, setLoadingPots] = useState(true);

    // ── Modal de Nova / Editar Transação ──────────────────────────────────────
    const [addModalVisible, setAddModalVisible] = useState(false);
    const [editTransactionId, setEditTransactionId] = useState<string | null>(null);
    const [editRecurrenceId, setEditRecurrenceId] = useState<string | null>(null);
    const [editApplyToAll, setEditApplyToAll] = useState(false);

    // Campos do formulário
    const [formTitle, setFormTitle] = useState('');
    const [formAmount, setFormAmount] = useState('');
    const [formCurrency, setFormCurrency] = useState('BRL');
    const [formDescription, setFormDescription] = useState('');
    const [formType, setFormType] = useState<'income' | 'expense' | 'pot'>('expense');
    const [formCategory, setFormCategory] = useState('Outros');
    const [formTags, setFormTags] = useState('');
    const [formDate, setFormDate] = useState(new Date());
    const [formIsRecurring, setFormIsRecurring] = useState(false);
    const [formRecurrenceType, setFormRecurrenceType] = useState<'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom'>('monthly');
    const [formRecurrenceEndDate, setFormRecurrenceEndDate] = useState('');
    const [formRecurrenceCustomStep, setFormRecurrenceCustomStep] = useState('1');
    const [formRecurrenceCustomUnit, setFormRecurrenceCustomUnit] = useState<'days' | 'weeks' | 'months' | 'years'>('months');
    const [formIsInstallment, setFormIsInstallment] = useState(false);
    const [formInstallmentCount, setFormInstallmentCount] = useState('2');
    const [isSubmitting, setIsSubmitting] = useState(false);

    // DateTimePicker
    const [showDatePicker, setShowDatePicker] = useState(false);
    const [showTimePicker, setShowTimePicker] = useState(false);
    const [showEndDatePicker, setShowEndDatePicker] = useState(false);

    // Pot selecionado no formulário
    const [formSelectedPotId, setFormSelectedPotId] = useState<string | null>(null);

    // ── Modal de Pot ──────────────────────────────────────────────────────────
    const [potModalVisible, setPotModalVisible] = useState(false);
    const [editPotId, setEditPotId] = useState<string | null>(null);
    const [potTitle, setPotTitle] = useState('');
    const [potGoal, setPotGoal] = useState('');
    const [potColor, setPotColor] = useState(POT_COLORS[0]);
    const [potDeposit, setPotDeposit] = useState('');
    const [isSubmittingPot, setIsSubmittingPot] = useState(false);

    // ── Firestore: Auth + Transações + Pots ──────────────────────────────────
    useEffect(() => {
        const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
            if (!user) {
                setLoadingTransactions(false);
                setLoadingPots(false);
                return;
            }

            const qTx = query(collection(db, 'transactions'), where('userId', '==', user.uid));
            const unsubscribeTx = onSnapshot(qTx, (snap) => {
                const data: Transaction[] = snap.docs.map(d => ({ id: d.id, ...d.data() } as Transaction));
                data.sort((a, b) => {
                    if (b.date !== a.date) return b.date.localeCompare(a.date);
                    return (b.time || '').localeCompare(a.time || '');
                });
                setTransactions(data);
                setLoadingTransactions(false);
            }, (err) => { console.error(err); setLoadingTransactions(false); });

            const qPots = query(collection(db, 'pots'), where('userId', '==', user.uid));
            const unsubscribePots = onSnapshot(qPots, (snap) => {
                const data: Pot[] = snap.docs.map(d => ({ id: d.id, ...d.data() } as Pot));
                setPots(data);
                setLoadingPots(false);
            }, (err) => { console.error(err); setLoadingPots(false); });

            return () => { unsubscribeTx(); unsubscribePots(); };
        });

        return () => unsubscribeAuth();
    }, []);

    // ── Cálculos de Resumo ────────────────────────────────────────────────────
    const now = new Date();
    const currentDateStr = getLocalYYYYMMDD(now);
    const currentTimeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    const thisMonth = currentDateStr.substring(0, 7);

    const pastTransactions = transactions.filter(t => {
        if (t.date < currentDateStr) return true;
        if (t.date === currentDateStr && (t.time || '00:00') <= currentTimeStr) return true;
        return false;
    });

    const futureTransactions = transactions.filter(t => {
        if (t.date > currentDateStr) return true;
        if (t.date === currentDateStr && (t.time || '00:00') > currentTimeStr) return true;
        return false;
    });

    const monthlyTransactions = pastTransactions.filter(t => t.date.startsWith(thisMonth));

    const totalIncome = monthlyTransactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const totalExpense = monthlyTransactions.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    const balance = totalIncome - totalExpense;
    const totalPots = pots.reduce((s, p) => s + p.balance, 0);

    const limitDate = new Date(now);
    limitDate.setDate(limitDate.getDate() + 7);
    const limitDateStr = getLocalYYYYMMDD(limitDate);

    const upcomingTransactions = futureTransactions
        .filter(t => t.date <= limitDateStr)
        .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));

    const tableTransactions = showFutureInTables
        ? [...futureTransactions.slice().sort((a, b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || '')), ...pastTransactions]
        : pastTransactions;

    // ── CRUD: Transações ──────────────────────────────────────────────────────
    const resetForm = () => {
        setFormTitle(''); setFormAmount(''); setFormCurrency('BRL');
        setFormDescription(''); setFormType('expense'); setFormCategory('Outros');
        setFormTags(''); setFormDate(new Date()); setFormIsRecurring(false);
        setFormRecurrenceType('monthly'); setFormRecurrenceEndDate('');
        setFormRecurrenceCustomStep('1'); setFormRecurrenceCustomUnit('months');
        setFormIsInstallment(false); setFormInstallmentCount('2');
        setEditTransactionId(null); setEditRecurrenceId(null); setEditApplyToAll(false);
        setFormSelectedPotId(null);
    };

    const openAddModal = () => { resetForm(); setAddModalVisible(true); };

    const openEditModal = (t: Transaction) => {
        setEditTransactionId(t.id);
        setEditRecurrenceId(t.recurrenceId || null);
        setEditApplyToAll(false);
        setFormTitle(t.title);
        setFormAmount(String(t.amount));
        setFormCurrency(t.currency || 'BRL');
        setFormDescription(t.description || '');
        setFormType(t.type as any);
        setFormCategory(t.category || 'Outros');
        setFormTags((t.tags || []).join(', '));
        const [y, mo, d] = t.date.split('-').map(Number);
        const [h, mi] = (t.time || '00:00').split(':').map(Number);
        setFormDate(new Date(y, mo - 1, d, h, mi));
        setAddModalVisible(true);
    };

    const handleSaveTransaction = async () => {
        if (!formTitle.trim()) { Alert.alert('Aviso', 'Preencha o título.'); return; }

        let cleanAmt = formAmount;
        if (cleanAmt.includes(',')) {
            // Se contem virgula assume padrao br (remove pontos, troca virgula por ponto p/ float)
            cleanAmt = cleanAmt.replace(/\./g, '').replace(',', '.');
        }
        const amountRaw = parseFloat(cleanAmt);

        if (isNaN(amountRaw) || amountRaw <= 0) { Alert.alert('Aviso', 'Informe um valor válido.'); return; }

        const user = auth.currentUser;
        if (!user) return;

        setIsSubmitting(true);

        const dateStr = getLocalYYYYMMDD(formDate);
        const hours = formDate.getHours().toString().padStart(2, '0');
        const minutes = formDate.getMinutes().toString().padStart(2, '0');
        const timeStr = `${hours}:${minutes}`;
        const tagsArray = formTags.split(',').map(t => t.trim()).filter(Boolean);

        // Conversão de moeda na hora de salvar
        let finalAmount = amountRaw;
        let finalCurrency = formCurrency;
        let finalDescription = formDescription.trim();

        if (formCurrency !== 'BRL') {
            try {
                // Tenta buscar a cotação pela ExchangeRate-API (mais estavel em react-native nativo do que awesomeapi)
                const response = await fetch(`https://api.exchangerate-api.com/v4/latest/${formCurrency}`);

                if (!response.ok) throw new Error('Falha HTTP');
                const data = await response.json();

                if (data && data.rates && data.rates.BRL) {
                    const rate = parseFloat(data.rates.BRL);
                    finalAmount = parseFloat((amountRaw * rate).toFixed(2));
                    finalCurrency = 'BRL';
                    finalDescription = `${finalDescription ? finalDescription + '\n\n' : ''}(Convertido de ${amountRaw.toFixed(2)} ${formCurrency} p/ BRL. Cotação: R$ ${rate.toFixed(2).replace('.', ',')})`;
                } else {
                    throw new Error('Moeda não encontrada');
                }
            } catch (err: any) {
                console.error("Erro na conversão: ", err);
                Alert.alert('Aviso', `Dificuldade em obter cotação (${err.message}). O valor foi salvo como base BRL e com a mesma moeda inicial (ou modifique após a estabilidade da sua internet).`);
                // Mantemos o valor original já que falhou
                finalAmount = amountRaw;
                finalCurrency = formCurrency;
            }
        }

        try {
            if (editTransactionId) {
                const originalTx = transactions.find(t => t.id === editTransactionId);
                const isPotTx = originalTx?.potId != null;
                const oldAmount = originalTx?.amount || 0;

                if (editRecurrenceId && editApplyToAll) {
                    // Edita TODOS da série
                    const qRec = query(collection(db, 'transactions'), where('recurrenceId', '==', editRecurrenceId));
                    const snap = await getDocs(qRec);
                    const batch = writeBatch(db);
                    snap.forEach(d => {
                        batch.update(d.ref, {
                            title: formTitle.trim(),
                            description: finalDescription,
                            amount: finalAmount,
                            currency: finalCurrency,
                            type: formType,
                            category: formCategory,
                            time: timeStr,
                            tags: tagsArray,
                        });
                    });
                    await batch.commit();
                } else {
                    // Edita só esta
                    const ref = doc(db, 'transactions', editTransactionId);
                    await updateDoc(ref, {
                        title: formTitle.trim(),
                        description: finalDescription,
                        amount: finalAmount,
                        currency: finalCurrency,
                        type: formType,
                        category: formCategory,
                        date: dateStr,
                        time: timeStr,
                        tags: tagsArray,
                    });

                    if (isPotTx && originalTx?.potId) {
                        const amountDiff = finalAmount - oldAmount;
                        if (amountDiff !== 0) {
                            const potTarget = pots.find(p => p.id === originalTx.potId);
                            if (potTarget) {
                                await updateDoc(doc(db, 'pots', potTarget.id), {
                                    balance: (typeof potTarget.balance === 'number' ? potTarget.balance : 0) + amountDiff,
                                });
                            }
                        }
                    }
                }
            } else if (formType === 'pot') {
                if (!formSelectedPotId) { Alert.alert('Erro', 'Selecione uma caixinha de destino.'); setIsSubmitting(false); return; }
                const potTarget = pots.find(p => p.id === formSelectedPotId);
                if (!potTarget) return;

                await addDoc(collection(db, 'transactions'), {
                    userId: user.uid,
                    title: formTitle.trim(),
                    description: finalDescription,
                    amount: finalAmount,
                    currency: finalCurrency,
                    type: 'expense',
                    category: 'Guardado',
                    potId: potTarget.id,
                    potTitle: potTarget.title,
                    date: dateStr,
                    time: timeStr,
                    tags: tagsArray,
                    createdAt: serverTimestamp(),
                });

                await updateDoc(doc(db, 'pots', potTarget.id), {
                    balance: (typeof potTarget.balance === 'number' ? potTarget.balance : 0) + finalAmount,
                });
            } else {
                // Nova transação (simples ou recorrente ou parcelada)
                const recurrenceId = (formIsRecurring || formIsInstallment) ? `rec_${user.uid}_${Date.now()}` : null;
                const batch = writeBatch(db);

                if (formIsInstallment) {
                    const countLimit = parseInt(formInstallmentCount) || 2;
                    let step = new Date(formDate);

                    for (let i = 1; i <= countLimit; i++) {
                        const ref = doc(collection(db, 'transactions'));
                        batch.set(ref, {
                            userId: user.uid,
                            title: formTitle.trim(),
                            description: finalDescription,
                            amount: finalAmount,
                            currency: finalCurrency,
                            type: formType,
                            category: formCategory,
                            date: getLocalYYYYMMDD(step),
                            time: timeStr,
                            tags: tagsArray,
                            recurrenceId,
                            installments: { current: i, total: countLimit },
                            createdAt: serverTimestamp(),
                        });
                        step.setMonth(step.getMonth() + 1);
                    }
                } else if (!formIsRecurring) {
                    const docRef = doc(collection(db, 'transactions'));
                    batch.set(docRef, {
                        userId: user.uid,
                        title: formTitle.trim(),
                        description: finalDescription,
                        amount: finalAmount,
                        currency: finalCurrency,
                        type: formType,
                        category: formCategory,
                        date: dateStr,
                        time: timeStr,
                        tags: tagsArray,
                        recurrenceId: null,
                        createdAt: serverTimestamp(),
                    });
                } else {
                    const limitDate = formRecurrenceEndDate
                        ? new Date(formRecurrenceEndDate)
                        : (() => { const d = new Date(formDate); d.setFullYear(d.getFullYear() + 1); return d; })();
                    limitDate.setHours(23, 59, 59, 999);

                    const customStep = parseInt(formRecurrenceCustomStep) || 1;
                    let step = new Date(formDate);
                    let count = 0;

                    const advance = (d: Date) => {
                        const nd = new Date(d);
                        if (formRecurrenceType === 'daily') nd.setDate(nd.getDate() + 1);
                        else if (formRecurrenceType === 'weekly') nd.setDate(nd.getDate() + 7);
                        else if (formRecurrenceType === 'monthly') nd.setMonth(nd.getMonth() + 1);
                        else if (formRecurrenceType === 'yearly') nd.setFullYear(nd.getFullYear() + 1);
                        else if (formRecurrenceType === 'custom') {
                            if (formRecurrenceCustomUnit === 'days') nd.setDate(nd.getDate() + customStep);
                            else if (formRecurrenceCustomUnit === 'weeks') nd.setDate(nd.getDate() + customStep * 7);
                            else if (formRecurrenceCustomUnit === 'months') nd.setMonth(nd.getMonth() + customStep);
                            else nd.setFullYear(nd.getFullYear() + customStep);
                        }
                        return nd;
                    };

                    while (step <= limitDate && count < 730) {
                        const ref = doc(collection(db, 'transactions'));
                        batch.set(ref, {
                            userId: user.uid,
                            title: formTitle.trim(),
                            description: finalDescription,
                            amount: finalAmount,
                            currency: finalCurrency,
                            type: formType,
                            category: formCategory,
                            date: getLocalYYYYMMDD(step),
                            time: timeStr,
                            tags: tagsArray,
                            recurrenceId,
                            createdAt: serverTimestamp(),
                        });
                        step = advance(step);
                        count++;
                    }
                }

                await batch.commit();
            }

            setAddModalVisible(false);
            resetForm();
        } catch (e: any) {
            Alert.alert('Erro', e.message);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleDeleteTransaction = (t: Transaction) => {
        const revertPotBalance = async (transaction: any) => {
            if (transaction.potId) {
                const potTarget = pots.find(p => p.id === transaction.potId);
                if (potTarget) {
                    await updateDoc(doc(db, 'pots', potTarget.id), {
                        balance: potTarget.balance - transaction.amount,
                    });
                }
            }
        };

        if (t.recurrenceId) {
            const isInstallment = !!t.installments;
            Alert.alert(
                isInstallment ? 'Excluir Parcelamento' : 'Excluir Recorrência',
                `"${t.title}" faz parte de uma série ${isInstallment ? 'parcelada' : 'recorrente'}.\nO que deseja fazer?`,
                [
                    { text: 'Cancelar', style: 'cancel' },
                    {
                        text: 'Apenas Esta',
                        onPress: async () => {
                            try {
                                await revertPotBalance(t);
                                await deleteDoc(doc(db, 'transactions', t.id));
                            }
                            catch (e: any) { Alert.alert('Erro', e.message); }
                        }
                    },
                    {
                        text: 'Excluir Todas',
                        style: 'destructive',
                        onPress: async () => {
                            try {
                                const q = query(collection(db, 'transactions'), where('recurrenceId', '==', t.recurrenceId));
                                const snap = await getDocs(q);
                                const batch = writeBatch(db);
                                // Para caixinhas com repetição (caso existam futuramente) precisaria fazer loop e abater
                                // mas como a inserção de Caixinha atual *nao suporta* repetição, isso é seguro
                                snap.forEach(d => {
                                    const data = d.data();
                                    if (data.potId) {
                                        // Pega o snapshot local mais recente ou faz manualmente, 
                                        // porem nao usamos caixinha com repetição ainda na API
                                    }
                                    batch.delete(d.ref);
                                });
                                await batch.commit();
                            } catch (e: any) { Alert.alert('Erro', e.message); }
                        }
                    },
                ]
            );
        } else {
            Alert.alert('Excluir', `Remover "${t.title}"?`, [
                { text: 'Cancelar', style: 'cancel' },
                {
                    text: 'Excluir', style: 'destructive',
                    onPress: async () => {
                        try {
                            await revertPotBalance(t);
                            await deleteDoc(doc(db, 'transactions', t.id));
                        }
                        catch (e: any) { Alert.alert('Erro', e.message); }
                    }
                }
            ]);
        }
    };

    // ── CRUD: Pots ────────────────────────────────────────────────────────────
    const resetPotForm = () => {
        setPotTitle(''); setPotGoal(''); setPotColor(POT_COLORS[0]);
        setPotDeposit(''); setEditPotId(null);
    };

    const openAddPot = () => { resetPotForm(); setPotModalVisible(true); };

    const openEditPot = (p: Pot) => {
        setEditPotId(p.id);
        setPotTitle(p.title); setPotGoal(p.goal ? String(p.goal) : '');
        setPotColor(p.color || POT_COLORS[0]); setPotDeposit('');
        setPotModalVisible(true);
    };

    const handleSavePot = async () => {
        if (!potTitle.trim()) { Alert.alert('Aviso', 'Nome da caixinha é obrigatório.'); return; }
        setIsSubmittingPot(true);
        try {
            const deposit = parseFloat(potDeposit.replace(',', '.')) || 0;
            if (editPotId) {
                const existing = pots.find(p => p.id === editPotId);
                await updateDoc(doc(db, 'pots', editPotId), {
                    title: potTitle.trim(),
                    goal: potGoal ? parseFloat(potGoal.replace(',', '.')) : null,
                    color: potColor,
                    balance: (existing?.balance || 0) + deposit,
                });
            } else {
                await addDoc(collection(db, 'pots'), {
                    title: potTitle.trim(),
                    goal: potGoal ? parseFloat(potGoal.replace(',', '.')) : null,
                    color: potColor,
                    balance: deposit,
                    userId: auth.currentUser?.uid,
                    createdAt: new Date().toISOString(),
                });
            }
            setPotModalVisible(false);
            resetPotForm();
        } catch (e: any) {
            Alert.alert('Erro', e.message);
        } finally {
            setIsSubmittingPot(false);
        }
    };

    const handleDeletePot = (p: Pot) => {
        Alert.alert('Excluir Caixinha', `Remover "${p.title}"?`, [
            { text: 'Cancelar', style: 'cancel' },
            {
                text: 'Excluir', style: 'destructive',
                onPress: async () => {
                    try { await deleteDoc(doc(db, 'pots', p.id)); }
                    catch (e: any) { Alert.alert('Erro', e.message); }
                }
            }
        ]);
    };

    // ── Render ────────────────────────────────────────────────────────────────
    return (
        <View className="flex-1 bg-slate-900">

            {/* ── Header ── */}
            <View className="px-6 pt-16 pb-4">
                <View className="flex-row justify-between items-start">
                    <View>
                        <Text className="text-white text-3xl font-extrabold mb-1">Finanças</Text>
                        <Text className="text-slate-400">Controle com inteligência</Text>
                    </View>
                    <TouchableOpacity onPress={activeTab === 'pots' ? openAddPot : openAddModal} className="bg-indigo-500 rounded-2xl w-12 h-12 flex items-center justify-center" style={{ elevation: 4 }}>
                        <Feather name="plus" size={24} color="white" />
                    </TouchableOpacity>
                </View>

                {/* ── Sub-tabs ── */}
                <View className="flex-row bg-slate-800 rounded-2xl p-1 border border-slate-700 mt-5">
                    {([
                        { key: 'dashboard', label: 'Resumo' },
                        { key: 'tables', label: 'Relatórios' },
                        { key: 'simulation', label: 'Simulação' },
                        { key: 'pots', label: 'Caixinhas' },
                    ] as const).map(tab => (
                        <TouchableOpacity
                            key={tab.key}
                            onPress={() => setActiveTab(tab.key)}
                            className={`flex-1 py-3 rounded-xl items-center justify-center ${activeTab === tab.key ? 'bg-indigo-500' : 'bg-transparent'}`}
                        >
                            <Text className={`font-bold text-[13px] ${activeTab === tab.key ? 'text-white' : 'text-slate-400'}`} numberOfLines={1}>
                                {tab.label}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </View>
            </View>

            {/* ── Conteúdo das Tabs ── */}
            <ScrollView className="flex-1 px-6" showsVerticalScrollIndicator={false}>

                {activeTab === 'dashboard' && (() => {
                    const today = new Date();
                    const catColors = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#f43f5e', '#84cc16'];

                    // ── Cálculos de Saldo e Médias ──────────────────────────────
                    const todayStr = getLocalYYYYMMDD(today);
                    const pastInc = pastTransactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
                    const pastExp = pastTransactions.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
                    const currentBalance = pastInc - pastExp;

                    const firstTxDateStr = pastTransactions.length > 0 ?
                        pastTransactions.reduce((min, p) => p.date < min ? p.date : min, pastTransactions[0].date)
                        : todayStr;
                    const oldestDate = new Date(firstTxDateStr);

                    const daysDiff = Math.max(1, Math.floor((today.getTime() - oldestDate.getTime()) / (1000 * 3600 * 24)) + 1);
                    const avgDailyExpense = pastExp / daysDiff;
                    const avgWeeklyExpense = avgDailyExpense * 7;
                    const avgMonthlyExpense = avgDailyExpense * 30;

                    // ── Insight: Estatísticas de Despesas (Mês Atual vs Passado) ──
                    const thisMonthStr = todayStr.substring(0, 7);
                    const dLastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
                    const lastMonthStr = dLastMonth.toISOString().substring(0, 7);
                    const lastMonthExp = pastTransactions.filter(t => t.type === 'expense' && t.date.startsWith(lastMonthStr)).reduce((s, t) => s + t.amount, 0);
                    const thisMonthExp = pastTransactions.filter(t => t.type === 'expense' && t.date.startsWith(thisMonthStr)).reduce((s, t) => s + t.amount, 0);
                    const expChangePct = lastMonthExp === 0 ? 0 : ((thisMonthExp - lastMonthExp) / lastMonthExp) * 100;
                    const changeColor = expChangePct > 0 ? 'text-rose-400' : 'text-emerald-400';
                    const changeIcon = expChangePct > 0 ? 'trending-up' : 'trending-down';

                    const top5ExpensesThisMonth = pastTransactions
                        .filter(t => t.type === 'expense' && t.date.startsWith(thisMonthStr))
                        .sort((a, b) => b.amount - a.amount)
                        .slice(0, 5);

                    // ── Dados para Gráficos ─────────────────────────────────────
                    let dataPoints: { label: string, income: number, expense: number, balance: number }[] = [];

                    if (chartTimeframe === 'day') {
                        const points = 7;
                        let runningBalance = currentBalance;
                        for (let i = 0; i < points; i++) {
                            const d = new Date(today);
                            d.setDate(d.getDate() - i);
                            const dStr = getLocalYYYYMMDD(d);
                            const dayTx = pastTransactions.filter(t => t.date === dStr);
                            const dayInc = dayTx.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
                            const dayExp = dayTx.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);

                            dataPoints.unshift({
                                label: `${d.getDate()}/${d.getMonth() + 1}`,
                                income: dayInc,
                                expense: dayExp,
                                balance: runningBalance
                            });
                            runningBalance = runningBalance - dayInc + dayExp;
                        }
                    } else if (chartTimeframe === 'month') {
                        let runningBalance = currentBalance;
                        for (let i = 0; i < 6; i++) {
                            const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
                            const mStr = d.toISOString().substring(0, 7);
                            const monthTx = pastTransactions.filter(t => t.date.startsWith(mStr));
                            const mInc = monthTx.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
                            const mExp = monthTx.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);

                            const label = d.toLocaleString('pt-BR', { month: 'short' });
                            dataPoints.unshift({
                                label: label.charAt(0).toUpperCase() + label.slice(1),
                                income: mInc,
                                expense: mExp,
                                balance: runningBalance
                            });
                            runningBalance = runningBalance - mInc + mExp;
                        }
                    } else {
                        let runningBalance = currentBalance;
                        for (let i = 0; i < 4; i++) {
                            const y = today.getFullYear() - i;
                            const yStr = `${y}`;
                            const yearTx = pastTransactions.filter(t => t.date.startsWith(yStr));
                            const yInc = yearTx.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
                            const yExp = yearTx.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);

                            dataPoints.unshift({
                                label: String(y),
                                income: yInc,
                                expense: yExp,
                                balance: runningBalance
                            });
                            runningBalance = runningBalance - yInc + yExp;
                        }
                    }

                    const maxBalance = Math.max(...dataPoints.map(d => d.balance), 1);
                    const minBalance = Math.min(...dataPoints.map(d => d.balance), 0);
                    const rangeBalance = maxBalance - minBalance || 1;
                    const maxBar = Math.max(...dataPoints.map(d => Math.max(d.income, d.expense)), 1);

                    const lineChartData = dataPoints.map(d => ({
                        value: d.balance,
                        label: d.label,
                        labelTextStyle: { color: '#64748b', fontSize: 10 }
                    }));

                    // ── Gastos por Categoria (Para manter a sessão existente) ──
                    const categorySums: Record<string, number> = {};
                    monthlyTransactions.filter(t => t.type === 'expense').forEach(t => {
                        const cat = t.category || 'Outros';
                        categorySums[cat] = (categorySums[cat] || 0) + t.amount;
                    });
                    const categoryEntries = Object.entries(categorySums)
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 8);

                    // ── Dados do Donut (Pie) Chart ──
                    const donutSlices: { cat: string, val: number, pct: number, color: string, path: string, isFull: boolean }[] = [];
                    if (categoryEntries.length > 0) {
                        let currentAngle = -Math.PI / 2;
                        const donutR = 40;
                        const donutCx = 50;
                        const donutCy = 50;
                        categoryEntries.forEach(([cat, val], idx) => {
                            const pct = totalExpense > 0 ? (val / totalExpense) : 0;
                            const color = catColors[idx % catColors.length];
                            if (pct === 0) return;
                            if (pct >= 0.999) {
                                donutSlices.push({ cat, val, pct, color, path: '', isFull: true });
                                return;
                            }
                            const startAngle = currentAngle;
                            const endAngle = currentAngle + (pct * Math.PI * 2);
                            const startX = donutCx + donutR * Math.cos(startAngle);
                            const startY = donutCy + donutR * Math.sin(startAngle);
                            const endX = donutCx + donutR * Math.cos(endAngle);
                            const endY = donutCy + donutR * Math.sin(endAngle);
                            const largeArcFlag = pct > 0.5 ? 1 : 0;
                            const path = `M ${startX} ${startY} A ${donutR} ${donutR} 0 ${largeArcFlag} 1 ${endX} ${endY}`;
                            donutSlices.push({ cat, val, pct, color, path, isFull: false });
                            currentAngle = endAngle;
                        });
                    }

                    return (
                        <>
                            {/* ══ Card de Saldo Atual & Futuro ══ */}
                            <TouchableOpacity
                                activeOpacity={0.9}
                                onPress={() => setIsBalanceExpanded(!isBalanceExpanded)}
                                className="rounded-3xl p-6 mb-4 mt-2 bg-indigo-600 shadow-xl"
                            >
                                <View className="flex-row justify-between items-center mb-1">
                                    <View className="flex-row items-center">
                                        <Text className="text-indigo-200 text-sm font-semibold mr-2">Saldo Atual</Text>
                                        <Feather name="info" size={14} color="#a5b4fc" />
                                    </View>
                                    <View className="bg-indigo-500/50 rounded-full p-1.5">
                                        <Feather name={isBalanceExpanded ? "chevron-up" : "chevron-down"} size={16} color="white" />
                                    </View>
                                </View>
                                <Text className="text-white font-extrabold mb-5" style={{ fontSize: 36 }}>{formatBRL(currentBalance)}</Text>

                                {/* Receita vs Despesa (Mês Atual) */}
                                <View className="flex-row justify-between mb-2">
                                    <View className="flex-1 mr-2 bg-white/10 rounded-2xl p-3">
                                        <View className="flex-row items-center mb-1">
                                            <Feather name="arrow-down-left" size={14} color="#34d399" style={{ marginRight: 4 }} />
                                            <Text className="text-indigo-200 text-[11px] font-semibold uppercase tracking-wider">Receitas (Mês)</Text>
                                        </View>
                                        <Text className="text-emerald-300 font-extrabold text-sm">{formatBRL(totalIncome)}</Text>
                                    </View>
                                    <View className="flex-1 ml-2 bg-white/10 rounded-2xl p-3">
                                        <View className="flex-row items-center mb-1">
                                            <Feather name="arrow-up-right" size={14} color="#fb7185" style={{ marginRight: 4 }} />
                                            <Text className="text-indigo-200 text-[11px] font-semibold uppercase tracking-wider">Despesas (Mês)</Text>
                                        </View>
                                        <Text className="text-rose-300 font-extrabold text-sm">{formatBRL(totalExpense)}</Text>
                                    </View>
                                </View>

                                {/* Dropdown: Transações Futuras */}
                                {isBalanceExpanded && (
                                    <View className="mt-4 border-t border-indigo-400/30 pt-4">
                                        <Text className="text-white font-bold mb-3">Próximos Lançamentos</Text>
                                        {upcomingTransactions.length === 0 ? (
                                            <Text className="text-indigo-200 text-xs">Nenhum lançamento futuro agendado.</Text>
                                        ) : (
                                            (() => {
                                                let runningBal = currentBalance;
                                                return upcomingTransactions.map((t) => {
                                                    if (t.type === 'income') runningBal += t.amount;
                                                    else if (t.type === 'expense') runningBal -= t.amount;

                                                    return (
                                                        <View key={t.id} className="flex-row items-center justify-between py-2 border-b border-indigo-500/30 last:border-0 last:pb-0">
                                                            <View className="flex-1 pr-4">
                                                                <Text className="text-white font-medium text-sm" numberOfLines={1}>{t.title}</Text>
                                                                <Text className="text-indigo-300 text-[10px]">{formatDateBr(t.date)}</Text>
                                                            </View>
                                                            <View className="items-end">
                                                                <Text className={`font-bold text-sm ${t.type === 'income' ? 'text-emerald-300' : 'text-rose-300'}`}>
                                                                    {t.type === 'expense' ? '-' : '+'}{formatBRL(t.amount)}
                                                                </Text>
                                                                <Text className="text-indigo-200 font-semibold text-[10px] mt-0.5">
                                                                    Saldo ficará: <Text className="text-white">{formatBRL(runningBal)}</Text>
                                                                </Text>
                                                            </View>
                                                        </View>
                                                    );
                                                });
                                            })()
                                        )}
                                    </View>
                                )}
                            </TouchableOpacity>

                            {/* ══ Métricas Médias de Gastos ══ */}
                            <View className="flex-row mb-4">
                                <View className="flex-1 mr-2 bg-slate-800 rounded-2xl p-4 border border-slate-700 justify-center items-center">
                                    <Text className="text-slate-400 text-[10px] font-bold uppercase tracking-wider mb-1 text-center">Gasto Méd / Dia</Text>
                                    <Text className="text-white font-extrabold text-sm">{formatBRL(avgDailyExpense)}</Text>
                                </View>
                                <View className="flex-1 mx-1 bg-slate-800 rounded-2xl p-4 border border-slate-700 justify-center items-center">
                                    <Text className="text-slate-400 text-[10px] font-bold uppercase tracking-wider mb-1 text-center">Gasto Méd / Sem</Text>
                                    <Text className="text-white font-extrabold text-sm">{formatBRL(avgWeeklyExpense)}</Text>
                                </View>
                                <View className="flex-1 ml-2 bg-slate-800 rounded-2xl p-4 border border-slate-700 justify-center items-center">
                                    <Text className="text-slate-400 text-[10px] font-bold uppercase tracking-wider mb-1 text-center">Gasto Méd / Mês</Text>
                                    <Text className="text-white font-extrabold text-sm">{formatBRL(avgMonthlyExpense)}</Text>
                                </View>
                            </View>

                            {pastTransactions.length > 0 ? (
                                <>
                                    {/* ══ Gráficos (Linha: Saldo, Barra: Receitas/Despesas) ══ */}
                                    <View className="bg-slate-800 rounded-3xl p-5 mb-4 border border-slate-700">
                                        <View className="flex-row justify-between items-center mb-4">
                                            <Text className="text-white font-bold text-base">Evolução do Saldo</Text>
                                            {/* Toggle Timeframe */}
                                            <View className="flex-row bg-slate-900 rounded-lg p-1 border border-slate-700">
                                                {['day', 'month', 'year'].map(tf => (
                                                    <TouchableOpacity
                                                        key={tf}
                                                        onPress={() => { setChartTimeframe(tf as any); setChartSelectedPoint(null); }}
                                                        className={`px-3 py-1 rounded-md ${chartTimeframe === tf ? 'bg-indigo-500' : 'bg-transparent'}`}
                                                    >
                                                        <Text className={`text-[10px] font-bold uppercase ${chartTimeframe === tf ? 'text-white' : 'text-slate-500'}`}>
                                                            {tf === 'day' ? 'Dia' : tf === 'month' ? 'Mês' : 'Ano'}
                                                        </Text>
                                                    </TouchableOpacity>
                                                ))}
                                            </View>
                                        </View>

                                        {/* Gifted Line Chart para Saldo com Gradient Area */}
                                        <View className="mb-2 w-full pt-4 items-center">
                                            <LineChart
                                                data={lineChartData}
                                                width={Dimensions.get('window').width - 90}
                                                maxValue={maxBalance > 0 ? maxBalance * 1.1 : 10}
                                                mostNegativeValue={minBalance < 0 ? minBalance * 1.1 : 0}
                                                stepValue={Math.max(1, Math.ceil(((maxBalance > 0 ? maxBalance : 10) - minBalance) / 4))}
                                                stepHeight={30}
                                                color="#818cf8"
                                                thickness={3}
                                                dataPointsColor="#818cf8"
                                                dataPointsRadius={4}
                                                initialSpacing={10}
                                                yAxisColor="transparent"
                                                yAxisThickness={0}
                                                rulesType="solid"
                                                rulesColor="rgba(255, 255, 255, 0.05)"
                                                yAxisTextStyle={{ color: '#64748b', fontSize: 10, textAlign: 'left' }}
                                                xAxisColor="transparent"
                                                scrollToEnd={true}
                                                pointerConfig={{
                                                    pointerStripUptoDataPoint: true,
                                                    pointerStripColor: '#818cf8',
                                                    pointerStripWidth: 2,
                                                    strokeDashArray: [2, 5],
                                                    pointerColor: '#6366f1',
                                                    radius: 4,
                                                    pointerLabelWidth: 80,
                                                    pointerLabelHeight: 30,
                                                    activatePointersOnLongPress: true,
                                                    autoAdjustPointerLabelPosition: true,
                                                    pointerLabelComponent: (items: any) => {
                                                        return (
                                                            <View className="bg-indigo-600 rounded-lg p-2 items-center justify-center -top-2">
                                                                <Text className="text-white text-[10px] font-extrabold">{formatBRL(items[0].value || 0)}</Text>
                                                            </View>
                                                        );
                                                    },
                                                }}
                                            />
                                        </View>

                                    </View>

                                    {/* ══ Gastos por Categoria (Doughnut Chart) ══ */}
                                    {categoryEntries.length > 0 && (
                                        <View className="bg-slate-800 rounded-3xl p-5 mb-4 border border-slate-700">
                                            <Text className="text-white font-bold text-base mb-6">Distribuição do Mês Atual</Text>

                                            <View className="flex-row items-center mb-2">
                                                {/* Donut Chart SVG */}
                                                <View style={{ width: 140, height: 140, marginRight: 16, alignItems: 'center', justifyContent: 'center' }}>
                                                    <Svg width="100%" height="100%" viewBox="0 0 100 100" style={{ position: 'absolute' }}>
                                                        {donutSlices.map((slice, i) => (
                                                            slice.isFull ? (
                                                                <Circle key={i} cx={50} cy={50} r={40} stroke={slice.color} strokeWidth={14} fill="none" />
                                                            ) : (
                                                                <Path
                                                                    key={i}
                                                                    d={slice.path}
                                                                    stroke={slice.color}
                                                                    strokeWidth={14}
                                                                    strokeLinecap="round"
                                                                    fill="none"
                                                                />
                                                            )
                                                        ))}
                                                    </Svg>
                                                    <View className="items-center justify-center">
                                                        <Text className="text-slate-400 text-[9px] font-bold tracking-widest mt-1">GASTOS</Text>
                                                        <Text className="text-white text-[13px] font-extrabold mt-0.5" numberOfLines={1}>
                                                            {totalExpense > 9999 ? `${(totalExpense / 1000).toFixed(1)}k` : formatBRL(totalExpense).split(' ')[1]}
                                                        </Text>
                                                    </View>
                                                </View>

                                                {/* Legend */}
                                                <View className="flex-1 justify-center border-l border-slate-700 pl-4 py-2">
                                                    {categoryEntries.slice(0, 5).map(([cat, val], idx) => {
                                                        const pct = totalExpense > 0 ? (val / totalExpense) * 100 : 0;
                                                        const color = catColors[idx % catColors.length];
                                                        return (
                                                            <View key={cat} className="flex-row items-center justify-between mb-3 w-full">
                                                                <View className="flex-row items-center flex-1 mr-2">
                                                                    <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color, marginRight: 8 }} />
                                                                    <Text className="text-slate-300 text-xs font-medium" numberOfLines={1}>{cat}</Text>
                                                                </View>
                                                                <Text className="text-white text-xs font-bold">{pct.toFixed(0)}%</Text>
                                                            </View>
                                                        );
                                                    })}
                                                    {categoryEntries.length > 5 && (
                                                        <View className="flex-row items-center mt-2 pt-2 border-t border-slate-700/50">
                                                            <Text className="text-slate-500 text-[10px] font-bold">+ {categoryEntries.length - 5} outras</Text>
                                                        </View>
                                                    )}
                                                </View>
                                            </View>
                                        </View>
                                    )}

                                    {/* ══ Estatísticas Insights ══ */}
                                    <View className="mb-4">
                                        <View className="bg-slate-800 rounded-3xl p-5 border border-slate-700 shadow-sm mb-4">
                                            <View className="flex-row items-center mb-3">
                                                <View className="bg-rose-500/20 p-2 rounded-xl mr-3">
                                                    <Feather name="alert-circle" size={16} color="#fb7185" />
                                                </View>
                                                <Text className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Top 5 Gastos (Mês Atual)</Text>
                                            </View>
                                            {top5ExpensesThisMonth.length > 0 ? (
                                                <View className="mt-2">
                                                    {top5ExpensesThisMonth.map((exp, idx) => (
                                                        <View key={exp.id || idx} className="flex-row justify-between items-center mb-3">
                                                            <View className="flex-row items-center flex-1 pr-2">
                                                                <Text className="text-slate-500 font-bold mr-2 text-xs">{idx + 1}.</Text>
                                                                <Text className="text-slate-300 text-xs font-medium" numberOfLines={1}>{exp.title}</Text>
                                                            </View>
                                                            <Text className="text-rose-400 font-bold text-xs">{formatBRL(exp.amount)}</Text>
                                                        </View>
                                                    ))}
                                                </View>
                                            ) : (
                                                <Text className="text-slate-500 mt-2 text-xs">Nenhum gasto neste mês</Text>
                                            )}
                                        </View>

                                        <View className="bg-slate-800 rounded-3xl p-5 border border-slate-700 shadow-sm flex-row items-center justify-between">
                                            <View className="flex-row items-center flex-1">
                                                <View className={`${changeIcon === 'trending-up' ? 'bg-rose-500/20' : 'bg-emerald-500/20'} p-2 rounded-xl mr-3`}>
                                                    <Feather name="activity" size={16} color={changeIcon === 'trending-up' ? '#fb7185' : '#34d399'} />
                                                </View>
                                                <View>
                                                    <Text className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Variância de Gastos</Text>
                                                    <View className="flex-row items-center mt-1">
                                                        {lastMonthExp !== 0 && <Feather name={changeIcon as any} size={12} className={changeColor} style={{ marginRight: 4 }} />}
                                                        <Text className="text-slate-500 text-xs font-medium">Vs. Mês Anterior</Text>
                                                    </View>
                                                </View>
                                            </View>
                                            <View className="items-end">
                                                <Text className="text-white font-extrabold text-xl">
                                                    {lastMonthExp === 0 ? 'N/A' : (
                                                        <Text className={changeColor}>
                                                            {expChangePct > 0 ? '+' : ''}{expChangePct.toFixed(1)}%
                                                        </Text>
                                                    )}
                                                </Text>
                                            </View>
                                        </View>
                                    </View>
                                </>
                            ) : (
                                <View className="bg-slate-800 rounded-3xl p-8 mb-4 border border-slate-700 items-center">
                                    <Feather name="bar-chart-2" size={40} color="#334155" style={{ marginBottom: 12 }} />
                                    <Text className="text-slate-400 font-semibold text-base mb-1">Sem dados de gastos</Text>
                                    <Text className="text-slate-600 text-xs text-center">Adicione transações para ver{'\n'}seus relatórios e balanços aqui.</Text>
                                </View>
                            )}
                        </>
                    );
                })()}


                {activeTab === 'tables' && (
                    <View className="mb-8">
                        {/* Cabeçalho com botões */}
                        <View className="flex-row items-center justify-between mb-4">
                            <Text className="text-white text-xl font-bold">Relatório Completo</Text>
                            <TouchableOpacity
                                onPress={() => setShowFutureInTables(!showFutureInTables)}
                                className={`flex-row items-center px-3 py-1.5 rounded-full border ${showFutureInTables ? 'bg-indigo-500/20 border-indigo-500' : 'bg-slate-800 border-slate-700'}`}
                            >
                                <Feather name={showFutureInTables ? 'eye-off' : 'eye'} size={13} color={showFutureInTables ? '#818cf8' : '#64748b'} style={{ marginRight: 4 }} />
                                <Text className={`text-xs font-semibold ${showFutureInTables ? 'text-indigo-400' : 'text-slate-400'}`}>
                                    {showFutureInTables ? 'Ocultar Futuro' : 'Ver Futuro'}
                                </Text>
                            </TouchableOpacity>
                        </View>

                        {/* Botão de adicionar mudou para o NavBar */}

                        {loadingTransactions ? (
                            <ActivityIndicator size="large" color="#6366f1" style={{ marginTop: 32 }} />
                        ) : (
                            <TransactionsTable
                                transactions={tableTransactions}
                                onEdit={openEditModal}
                                onDelete={handleDeleteTransaction}
                            />
                        )}
                    </View>
                )}

                {/* ══════════════════════════════════════════════════════════════════
                    ABA: SIMULAÇÃO
                ══════════════════════════════════════════════════════════════════ */}
                {activeTab === 'simulation' && (
                    <View className="mb-8">
                        <Text className="text-white text-xl font-bold mb-2">Simulação</Text>
                        <Text className="text-slate-400 text-xs mb-4">Escolha uma data no calendário para ver saldos projetados e simular lançamentos extras.</Text>

                        <View className="rounded-2xl overflow-hidden mb-4 border border-slate-700">
                            <Calendar
                                theme={{
                                    calendarBackground: '#1e293b',
                                    textSectionTitleColor: '#94a3b8',
                                    selectedDayBackgroundColor: '#6366f1',
                                    selectedDayTextColor: '#ffffff',
                                    todayTextColor: '#818cf8',
                                    dayTextColor: '#f8fafc',
                                    textDisabledColor: '#475569',
                                    arrowColor: '#818cf8',
                                    monthTextColor: '#f8fafc',
                                    textMonthFontWeight: 'bold',
                                }}
                                onDayPress={(day: any) => {
                                    setSimSelectedDate(day.dateString);
                                    setSimSelectedWallet('main');
                                    setSimItems([]);
                                    setSimModalVisible(true);
                                }}
                                markedDates={{
                                    [currentDateStr]: { marked: true, dotColor: '#818cf8' },
                                }}
                            />
                        </View>
                    </View>
                )}

                {/* ══════════════════════════════════════════════════════════════════
                    ABA: CAIXINHAS
                ══════════════════════════════════════════════════════════════════ */}
                {activeTab === 'pots' && (
                    <View className="mb-8">
                        <View className="flex-row justify-between items-center mb-4">
                            <Text className="text-white text-xl font-bold">Resumo das Caixinhas</Text>
                        </View>

                        {/* Resumo geral */}
                        {pots.length > 0 && (
                            <View className="bg-slate-800 rounded-2xl p-4 mb-4 border border-slate-700 flex-row justify-between items-center">
                                <View>
                                    <Text className="text-slate-400 text-xs">Total guardado</Text>
                                    <Text className="text-white font-extrabold text-xl">{formatBRL(totalPots)}</Text>
                                </View>
                                <View>
                                    <Text className="text-slate-400 text-xs text-right">{pots.length} caixinha{pots.length > 1 ? 's' : ''}</Text>
                                </View>
                            </View>
                        )}

                        {loadingPots ? (
                            <ActivityIndicator color="#6366f1" />
                        ) : pots.length === 0 ? (
                            <View className="bg-slate-800 p-8 rounded-2xl items-center border border-slate-700">
                                <Feather name="box" size={40} color="#475569" style={{ marginBottom: 12 }} />
                                <Text className="text-slate-400 text-center text-base font-semibold mb-1">Nenhuma caixinha ainda</Text>
                                <Text className="text-slate-500 text-center text-xs mb-4">Crie uma para guardar dinheiro com objetivo!</Text>
                                <TouchableOpacity onPress={openAddPot} className="bg-indigo-500 px-6 py-3 rounded-xl">
                                    <Text className="text-white font-bold">Criar Caixinha</Text>
                                </TouchableOpacity>
                            </View>
                        ) : (
                            pots.map(p => {
                                const progress = p.goal ? Math.min((p.balance / p.goal) * 100, 100) : null;
                                return (
                                    <TouchableOpacity
                                        key={p.id}
                                        onPress={() => openEditPot(p)}
                                        onLongPress={() => handleDeletePot(p)}
                                        className="bg-slate-800 p-4 rounded-2xl mb-3 border border-slate-700"
                                    >
                                        <View className="flex-row items-center mb-3">
                                            <View className="w-12 h-12 rounded-xl items-center justify-center mr-3" style={{ backgroundColor: `${p.color}22` }}>
                                                <Feather name="box" size={20} color={p.color} />
                                            </View>
                                            <View className="flex-1">
                                                <Text className="text-white font-bold text-base">{p.title}</Text>
                                                {p.goal && <Text className="text-slate-500 text-xs">Meta: {formatBRL(p.goal)}</Text>}
                                            </View>
                                            <View className="items-end">
                                                <Text className="text-white font-extrabold text-base">{formatBRL(p.balance)}</Text>
                                                {p.goal && <Text className="text-slate-500 text-xs">{progress?.toFixed(0)}%</Text>}
                                            </View>
                                        </View>
                                        {progress !== null && (
                                            <View className="h-2 bg-slate-700 rounded-full w-full">
                                                <View
                                                    className="h-2 rounded-full"
                                                    style={{ width: `${progress}%`, backgroundColor: p.color }}
                                                />
                                            </View>
                                        )}
                                    </TouchableOpacity>
                                );
                            })
                        )}
                    </View>
                )}

            </ScrollView>

            {/* ══════════════════════════════════════════════════════════════════
                Modal: Nova / Editar Transação
            ══════════════════════════════════════════════════════════════════ */}
            <Modal
                animationType="slide"
                transparent
                visible={addModalVisible}
                onRequestClose={() => { setAddModalVisible(false); resetForm(); }}
            >
                <View className="flex-1 justify-end bg-black/50">
                    <ScrollView
                        className="bg-slate-800 rounded-t-3xl border-t border-slate-700"
                        style={{ maxHeight: screenWidth * 1.8 }}
                        keyboardShouldPersistTaps="handled"
                        showsVerticalScrollIndicator={false}
                    >
                        <View className="p-6">
                            {/* Header Modal */}
                            <View className="flex-row justify-between items-center mb-6">
                                <Text className="text-white text-xl font-bold">
                                    {editTransactionId ? 'Editar Transação' : 'Nova Transação'}
                                </Text>
                                <TouchableOpacity onPress={() => { setAddModalVisible(false); resetForm(); }}>
                                    <Feather name="x" size={24} color="#94a3b8" />
                                </TouchableOpacity>
                            </View>

                            {/* Aviso "Aplicar a todas" ao editar recorrente */}
                            {editTransactionId && editRecurrenceId && (() => {
                                const isInstallment = !!transactions.find(t => t.id === editTransactionId)?.installments;
                                return (
                                    <TouchableOpacity
                                        onPress={() => setEditApplyToAll(!editApplyToAll)}
                                        className={`flex-row items-center p-3 rounded-xl mb-4 border ${editApplyToAll ? 'bg-indigo-500/20 border-indigo-500' : 'bg-slate-900 border-slate-700'}`}
                                    >
                                        <View className={`w-5 h-5 rounded border-2 items-center justify-center mr-2 ${editApplyToAll ? 'bg-indigo-500 border-indigo-500' : 'border-slate-500'}`}>
                                            {editApplyToAll && <Feather name="check" size={12} color="white" />}
                                        </View>
                                        <View className="flex-1">
                                            <Text className={`text-sm font-bold ${editApplyToAll ? 'text-indigo-300' : 'text-slate-300'}`}>
                                                {isInstallment ? 'Aplicar a todas as parcelas' : 'Aplicar a todas as repetições'}
                                            </Text>
                                            <Text className="text-slate-500 text-xs">
                                                {isInstallment ? 'Altera valor, título ou categoria do carnê' : 'Altera todos os registros desta série'}
                                            </Text>
                                        </View>
                                        <Feather name={isInstallment ? "layers" : "repeat"} size={16} color={editApplyToAll ? '#818cf8' : '#475569'} />
                                    </TouchableOpacity>
                                );
                            })()}

                            {/* Tipo */}
                            {!editTransactionId && (
                                <View className="flex-row bg-slate-900 rounded-xl p-1 mb-4 border border-slate-700">
                                    <TouchableOpacity
                                        onPress={() => setFormType('income')}
                                        className={`flex-1 py-2.5 rounded-lg items-center ${formType === 'income' ? 'bg-emerald-500' : 'bg-transparent'}`}
                                    >
                                        <Text className={`font-bold text-sm ${formType === 'income' ? 'text-white' : 'text-slate-400'}`}>+ Receita</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        onPress={() => setFormType('pot')}
                                        className={`flex-1 py-2.5 rounded-lg items-center ${formType === 'pot' ? 'bg-indigo-500' : 'bg-transparent'}`}
                                    >
                                        <Text className={`font-bold text-sm ${formType === 'pot' ? 'text-white' : 'text-slate-400'}`}>Guardar</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        onPress={() => setFormType('expense')}
                                        className={`flex-1 py-2.5 rounded-lg items-center ${formType === 'expense' ? 'bg-rose-500' : 'bg-transparent'}`}
                                    >
                                        <Text className={`font-bold text-sm ${formType === 'expense' ? 'text-white' : 'text-slate-400'}`}>− Despesa</Text>
                                    </TouchableOpacity>
                                </View>
                            )}

                            {/* Título */}
                            <Text className="text-slate-400 text-xs uppercase mb-1 ml-1">Título *</Text>
                            <TextInput
                                value={formTitle} onChangeText={setFormTitle}
                                placeholder="Ex: Aluguel, Salário..."
                                placeholderTextColor="#475569"
                                className="bg-slate-900 text-white p-4 rounded-xl mb-4 border border-slate-700 text-base"
                            />

                            {/* Moeda + Valor */}
                            <View className="flex-row mb-4">
                                <View className="mr-2" style={{ width: 130 }}>
                                    <Text className="text-slate-400 text-xs uppercase mb-1 ml-1">Moeda</Text>
                                    <View className="bg-slate-900 border border-slate-700 rounded-xl overflow-hidden h-14 justify-center">
                                        <Picker
                                            selectedValue={formCurrency}
                                            style={{ color: '#ffffff' }}
                                            dropdownIconColor="#94a3b8"
                                            onValueChange={(v) => setFormCurrency(v)}
                                        >
                                            <Picker.Item label="Real (BRL)" value="BRL" />
                                            <Picker.Item label="Dólar (USD)" value="USD" />
                                            <Picker.Item label="Euro (EUR)" value="EUR" />
                                        </Picker>
                                    </View>
                                </View>
                                <View className="flex-1">
                                    <Text className="text-slate-400 text-xs uppercase mb-1 ml-1">Valor *</Text>
                                    <TextInput
                                        value={formAmount} onChangeText={setFormAmount}
                                        placeholder="0,00"
                                        placeholderTextColor="#475569"
                                        keyboardType="decimal-pad"
                                        className="bg-slate-900 text-white px-4 h-14 rounded-xl border border-slate-700 text-base"
                                    />
                                </View>
                            </View>

                            {/* Categorias */}
                            {(formType === 'expense' || formType === 'income') && (
                                <View className="mb-4">
                                    <Text className="text-slate-400 text-xs uppercase mb-2 ml-1">Categoria</Text>
                                    <ScrollView horizontal showsHorizontalScrollIndicator={false} className="pb-2">
                                        {(formType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).map(cat => (
                                            <TouchableOpacity
                                                key={cat}
                                                onPress={() => setFormCategory(cat)}
                                                className={`px-4 py-2 rounded-full mr-2 border ${formCategory === cat
                                                    ? (formType === 'income' ? 'bg-emerald-500 border-emerald-500' : 'bg-rose-500 border-rose-500')
                                                    : 'bg-slate-900 border-slate-700'}`}
                                            >
                                                <Text className={`text-sm font-semibold ${formCategory === cat ? 'text-white' : 'text-slate-400'}`}>{cat}</Text>
                                            </TouchableOpacity>
                                        ))}
                                    </ScrollView>
                                </View>
                            )}

                            {/* Caixinha destino */}
                            {formType === 'pot' && (
                                <View className="mb-4">
                                    <Text className="text-slate-400 text-xs uppercase mb-1 ml-1">Destino (Caixinha)</Text>
                                    {pots.length > 0 ? (
                                        <View className="bg-slate-900 border border-slate-700 rounded-xl overflow-hidden h-14 justify-center">
                                            <Picker
                                                selectedValue={formSelectedPotId}
                                                style={{ color: '#ffffff' }}
                                                dropdownIconColor="#94a3b8"
                                                onValueChange={(v) => setFormSelectedPotId(v)}
                                            >
                                                <Picker.Item label="Selecione uma Caixinha" value={null} />
                                                {pots.map(pot => (
                                                    <Picker.Item key={pot.id} label={pot.title} value={pot.id} />
                                                ))}
                                            </Picker>
                                        </View>
                                    ) : (
                                        <View className="bg-slate-900 border border-amber-500/50 rounded-xl p-4 flex-row items-center">
                                            <Feather name="alert-circle" size={16} color="#fbbf24" style={{ marginRight: 8 }} />
                                            <Text className="text-amber-200 text-xs flex-1">Você não possui caixinhas. Crie uma primeiro.</Text>
                                        </View>
                                    )}
                                </View>
                            )}

                            {/* Descrição */}
                            <Text className="text-slate-400 text-xs uppercase mb-1 ml-1">Descrição (Opcional)</Text>
                            <TextInput
                                value={formDescription} onChangeText={setFormDescription}
                                placeholder="Detalhes adicionais..."
                                placeholderTextColor="#475569"
                                multiline
                                numberOfLines={2}
                                className="bg-slate-900 text-white p-4 rounded-xl mb-4 border border-slate-700 text-base"
                                textAlignVertical="top"
                                style={{ minHeight: 60 }}
                            />

                            {/* Data + Hora */}
                            <View className="flex-row mb-4">
                                <View className="flex-1 mr-2">
                                    <Text className="text-slate-400 text-xs uppercase mb-1 ml-1">Data</Text>
                                    <TouchableOpacity
                                        onPress={() => setShowDatePicker(true)}
                                        className="bg-slate-900 border border-slate-700 rounded-xl px-4 h-14 flex-row items-center"
                                    >
                                        <Feather name="calendar" size={16} color="#94a3b8" style={{ marginRight: 8 }} />
                                        <Text className="text-white">{formatDateBr(formDate.toISOString().split('T')[0])}</Text>
                                    </TouchableOpacity>
                                </View>
                                <View className="flex-1">
                                    <Text className="text-slate-400 text-xs uppercase mb-1 ml-1">Hora</Text>
                                    <TouchableOpacity
                                        onPress={() => setShowTimePicker(true)}
                                        className="bg-slate-900 border border-slate-700 rounded-xl px-4 h-14 flex-row items-center"
                                    >
                                        <Feather name="clock" size={16} color="#94a3b8" style={{ marginRight: 8 }} />
                                        <Text className="text-white">{formDate.getHours().toString().padStart(2, '0')}:{formDate.getMinutes().toString().padStart(2, '0')}</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>

                            {showDatePicker && (
                                <DateTimePicker
                                    value={formDate}
                                    mode="date"
                                    display="default"
                                    onChange={(_, d) => { setShowDatePicker(false); if (d) setFormDate(d); }}
                                />
                            )}
                            {showTimePicker && (
                                <DateTimePicker
                                    value={formDate}
                                    mode="time"
                                    display="default"
                                    onChange={(_, d) => { setShowTimePicker(false); if (d) setFormDate(d); }}
                                />
                            )}

                            {/* Tags */}
                            <Text className="text-slate-400 text-xs uppercase mb-1 ml-1">Tags (separadas por vírgula)</Text>
                            <TextInput
                                value={formTags} onChangeText={setFormTags}
                                placeholder="fixo, conta, mensal"
                                placeholderTextColor="#475569"
                                className="bg-slate-900 text-white p-4 rounded-xl mb-4 border border-slate-700 text-base"
                            />

                            {/* Lançamento Parcelado */}
                            {!editTransactionId && formType !== 'pot' && !formIsRecurring && (
                                <View className="flex-row items-center justify-between bg-slate-900 p-4 rounded-xl mb-4 border border-slate-700">
                                    <View>
                                        <Text className="text-white font-semibold">Lançamento Parcelado</Text>
                                        <Text className="text-slate-500 text-xs">Dividir em meses futuros</Text>
                                    </View>
                                    <Switch
                                        value={formIsInstallment}
                                        onValueChange={setFormIsInstallment}
                                        trackColor={{ false: '#334155', true: '#6366f1' }}
                                        thumbColor="white"
                                    />
                                </View>
                            )}

                            {formIsInstallment && !editTransactionId && formType !== 'pot' && !formIsRecurring && (
                                <View className="mb-4">
                                    <Text className="text-slate-400 text-xs uppercase mb-2 ml-1">Quantidade de Parcelas</Text>
                                    <TextInput
                                        value={formInstallmentCount} onChangeText={setFormInstallmentCount}
                                        placeholder="Ex: 12"
                                        keyboardType="numeric"
                                        placeholderTextColor="#475569"
                                        className="bg-slate-900 border border-slate-700 text-white rounded-xl px-4 h-14 text-base"
                                    />
                                </View>
                            )}

                            {/* Recorrência */}
                            {!editTransactionId && formType !== 'pot' && !formIsInstallment && (
                                <View className="flex-row items-center justify-between bg-slate-900 p-4 rounded-xl mb-4 border border-slate-700">
                                    <View>
                                        <Text className="text-white font-semibold">Transação Recorrente</Text>
                                        <Text className="text-slate-500 text-xs">Repetir automaticamente</Text>
                                    </View>
                                    <Switch
                                        value={formIsRecurring}
                                        onValueChange={setFormIsRecurring}
                                        trackColor={{ false: '#334155', true: '#6366f1' }}
                                        thumbColor="white"
                                    />
                                </View>
                            )}

                            {formIsRecurring && !editTransactionId && formType !== 'pot' && (
                                <View className="mb-4">
                                    <Text className="text-slate-400 text-xs uppercase mb-2 ml-1">Frequência</Text>
                                    <View className="flex-row flex-wrap">
                                        {(['daily', 'weekly', 'monthly', 'yearly', 'custom'] as const).map(r => (
                                            <TouchableOpacity
                                                key={r}
                                                onPress={() => setFormRecurrenceType(r)}
                                                className={`px-4 py-2 rounded-xl mr-2 mb-2 border ${formRecurrenceType === r ? 'bg-indigo-500 border-indigo-500' : 'bg-slate-900 border-slate-700'}`}
                                            >
                                                <Text className={`text-sm font-semibold ${formRecurrenceType === r ? 'text-white' : 'text-slate-400'}`}>
                                                    {{ daily: 'Diário', weekly: 'Semanal', monthly: 'Mensal', yearly: 'Anual', custom: 'Personalizado' }[r]}
                                                </Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>

                                    {formRecurrenceType === 'custom' && (
                                        <View className="flex-row items-center mt-2 mb-2">
                                            <TextInput
                                                value={formRecurrenceCustomStep}
                                                onChangeText={setFormRecurrenceCustomStep}
                                                keyboardType="numeric"
                                                className="bg-slate-900 border border-slate-700 text-white rounded-xl px-4 h-12 mr-2 text-base"
                                                style={{ width: 70 }}
                                            />
                                            <View className="flex-1 bg-slate-900 border border-slate-700 rounded-xl overflow-hidden h-12 justify-center">
                                                <Picker
                                                    selectedValue={formRecurrenceCustomUnit}
                                                    style={{ color: '#ffffff' }}
                                                    dropdownIconColor="#94a3b8"
                                                    onValueChange={(v) => setFormRecurrenceCustomUnit(v)}
                                                >
                                                    <Picker.Item label="Dia(s)" value="days" />
                                                    <Picker.Item label="Semana(s)" value="weeks" />
                                                    <Picker.Item label="Mês(es)" value="months" />
                                                    <Picker.Item label="Ano(s)" value="years" />
                                                </Picker>
                                            </View>
                                        </View>
                                    )}

                                    <Text className="text-slate-400 text-xs uppercase mb-1 ml-1 mt-2">Data final (deixe vazio = 1 ano)</Text>
                                    <TouchableOpacity
                                        onPress={() => setShowEndDatePicker(true)}
                                        className="bg-slate-900 border border-slate-700 rounded-xl px-4 h-12 flex-row items-center"
                                    >
                                        <Feather name="calendar" size={16} color="#94a3b8" style={{ marginRight: 8 }} />
                                        <Text className="text-white text-sm">
                                            {formRecurrenceEndDate ? formatDateBr(formRecurrenceEndDate) : 'Toque para definir'}
                                        </Text>
                                    </TouchableOpacity>
                                    {showEndDatePicker && (
                                        <DateTimePicker
                                            value={formRecurrenceEndDate ? new Date(formRecurrenceEndDate) : new Date()}
                                            mode="date"
                                            display="default"
                                            onChange={(_, d) => {
                                                setShowEndDatePicker(false);
                                                if (d) setFormRecurrenceEndDate(d.toISOString().split('T')[0]);
                                            }}
                                        />
                                    )}
                                </View>
                            )}

                            {/* Botão Salvar */}
                            <TouchableOpacity
                                onPress={handleSaveTransaction}
                                disabled={isSubmitting}
                                className={`p-4 rounded-2xl items-center mb-4 mt-2 ${isSubmitting ? 'bg-slate-600' : 'bg-indigo-500'}`}
                            >
                                {isSubmitting
                                    ? <ActivityIndicator color="white" />
                                    : <Text className="text-white font-bold text-base">
                                        {editTransactionId ? 'Salvar Alterações' : 'Adicionar Transação'}
                                    </Text>
                                }
                            </TouchableOpacity>
                        </View>
                    </ScrollView>
                </View>
            </Modal>

            {/* ══════════════════════════════════════════════════════════════════
                Modal: Nova / Editar Caixinha
            ══════════════════════════════════════════════════════════════════ */}
            <Modal
                animationType="slide"
                transparent
                visible={potModalVisible}
                onRequestClose={() => { setPotModalVisible(false); resetPotForm(); }}
            >
                <View className="flex-1 justify-end bg-black/50">
                    <View className="bg-slate-800 rounded-t-3xl border-t border-slate-700 p-6">
                        <View className="flex-row justify-between items-center mb-6">
                            <Text className="text-white text-xl font-bold">
                                {editPotId ? 'Editar Caixinha' : 'Nova Caixinha'}
                            </Text>
                            <TouchableOpacity onPress={() => { setPotModalVisible(false); resetPotForm(); }}>
                                <Feather name="x" size={24} color="#94a3b8" />
                            </TouchableOpacity>
                        </View>

                        <Text className="text-slate-400 text-xs uppercase mb-1 ml-1">Nome *</Text>
                        <TextInput
                            value={potTitle} onChangeText={setPotTitle}
                            placeholder="Ex: Viagem, Reserva de Emergência..."
                            placeholderTextColor="#475569"
                            className="bg-slate-900 text-white p-4 rounded-xl mb-4 border border-slate-700 text-base"
                        />

                        <Text className="text-slate-400 text-xs uppercase mb-1 ml-1">Meta (opcional)</Text>
                        <TextInput
                            value={potGoal} onChangeText={setPotGoal}
                            placeholder="0,00"
                            placeholderTextColor="#475569"
                            keyboardType="decimal-pad"
                            className="bg-slate-900 text-white p-4 rounded-xl mb-4 border border-slate-700 text-base"
                        />

                        <Text className="text-slate-400 text-xs uppercase mb-1 ml-1">
                            {editPotId ? 'Depositar / Retirar Valor' : 'Valor Inicial'}
                        </Text>
                        <TextInput
                            value={potDeposit} onChangeText={setPotDeposit}
                            placeholder="0,00"
                            placeholderTextColor="#475569"
                            keyboardType="decimal-pad"
                            className="bg-slate-900 text-white p-4 rounded-xl mb-4 border border-slate-700 text-base"
                        />

                        {/* Seletor de cor */}
                        <Text className="text-slate-400 text-xs uppercase mb-2 ml-1">Cor</Text>
                        <View className="flex-row mb-6">
                            {POT_COLORS.map(c => (
                                <TouchableOpacity
                                    key={c}
                                    onPress={() => setPotColor(c)}
                                    className={`w-8 h-8 rounded-full mr-3 items-center justify-center border-2 ${potColor === c ? 'border-white' : 'border-transparent'}`}
                                    style={{ backgroundColor: c }}
                                >
                                    {potColor === c && <Feather name="check" size={14} color="white" />}
                                </TouchableOpacity>
                            ))}
                        </View>

                        <TouchableOpacity
                            onPress={handleSavePot}
                            disabled={isSubmittingPot}
                            className={`p-4 rounded-2xl items-center ${isSubmittingPot ? 'bg-slate-600' : 'bg-indigo-500'}`}
                        >
                            {isSubmittingPot
                                ? <ActivityIndicator color="white" />
                                : <Text className="text-white font-bold text-base">
                                    {editPotId ? 'Salvar' : 'Criar Caixinha'}
                                </Text>
                            }
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* Modal de Simulação da Carteira Específica */}
            <Modal
                animationType="slide"
                transparent
                visible={simModalVisible}
                onRequestClose={() => { setSimModalVisible(false); setSimSelectedDate(null); }}
            >
                <View className="flex-1 justify-end bg-black/50">
                    <View className="bg-slate-800 rounded-t-3xl border-t border-slate-700 p-6 h-[85%]">
                        <View className="flex-row justify-between items-center mb-6">
                            <View>
                                <Text className="text-white text-xl font-extrabold">Detalhes da Simulação</Text>
                                <Text className="text-slate-400 text-xs">
                                    Baseado no dia: {simSelectedDate ? simSelectedDate.split('-').reverse().join('/') : ''}
                                </Text>
                            </View>
                            <TouchableOpacity onPress={() => { setSimModalVisible(false); setSimSelectedDate(null); }}>
                                <Feather name="x" size={24} color="#94a3b8" />
                            </TouchableOpacity>
                        </View>

                        <Text className="text-slate-400 text-[10px] uppercase font-bold mb-3">Carteira a simular</Text>
                        <View className="mb-6">
                            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                                <TouchableOpacity
                                    onPress={() => setSimSelectedWallet('main')}
                                    className={`px-4 py-2 rounded-full border mr-2 ${simSelectedWallet === 'main' ? 'bg-indigo-500/20 border-indigo-500' : 'bg-slate-700 border-slate-600'}`}
                                >
                                    <Text className={`font-bold ${simSelectedWallet === 'main' ? 'text-indigo-400' : 'text-slate-300'}`}>Saldo Atual</Text>
                                </TouchableOpacity>
                                {pots.map(pot => (
                                    <TouchableOpacity
                                        key={pot.id}
                                        onPress={() => setSimSelectedWallet(pot.id)}
                                        className={`px-4 py-2 rounded-full border mr-2 flex-row items-center ${simSelectedWallet === pot.id ? 'bg-indigo-500/20 border-indigo-500' : 'bg-slate-700 border-slate-600'}`}
                                    >
                                        <View className="w-2 h-2 rounded-full mr-2" style={{ backgroundColor: pot.color }} />
                                        <Text className={`font-bold ${simSelectedWallet === pot.id ? 'text-indigo-400' : 'text-slate-300'}`}>{pot.title}</Text>
                                    </TouchableOpacity>
                                ))}
                            </ScrollView>
                        </View>

                        <ScrollView showsVerticalScrollIndicator={false} className="flex-1">
                            {(() => {
                                let baseBalance = 0;
                                if (simSelectedWallet === 'main') {
                                    // Pega transações REAIS até a data
                                    const pastAndCurrentTx = transactions.filter(t => t.date <= (simSelectedDate || currentDateStr));
                                    const inc = pastAndCurrentTx.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
                                    const exp = pastAndCurrentTx.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
                                    baseBalance = inc - exp;
                                } else {
                                    const pot = pots.find(p => p.id === simSelectedWallet);
                                    if (pot) baseBalance = pot.balance; // Caixinhas nao tem historico na db atual, pega base atual
                                }

                                const simInc = simItems.filter(i => i.type === 'income').reduce((s, i) => s + i.amount, 0);
                                const simExp = simItems.filter(i => i.type === 'expense').reduce((s, i) => s + i.amount, 0);
                                const simFinal = baseBalance + simInc - simExp;

                                return (
                                    <>
                                        <View className="flex-row gap-3 mb-6">
                                            <View className="flex-1 bg-slate-900 rounded-2xl p-4 border border-slate-700">
                                                <Text className="text-slate-400 text-[10px] uppercase font-bold mb-1">Base na data</Text>
                                                <Text className="text-white text-lg font-bold">R$ {baseBalance.toFixed(2).replace('.', ',')}</Text>
                                            </View>
                                            <View className={`flex-1 rounded-2xl p-4 border ${simFinal >= 0 ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-rose-500/10 border-rose-500/30'}`}>
                                                <Text className="text-slate-400 text-[10px] uppercase font-bold mb-1">Proj. Final</Text>
                                                <Text className={`text-lg font-bold ${simFinal >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>R$ {simFinal.toFixed(2).replace('.', ',')}</Text>
                                            </View>
                                        </View>

                                        {/* Form Simulação */}
                                        <View className="bg-slate-900/50 rounded-2xl p-4 mb-6 border border-slate-700">
                                            <Text className="text-slate-400 text-[10px] uppercase mb-3 font-bold">Nova Movimentação Lúdica</Text>
                                            <View className="flex-row bg-slate-800 rounded-xl p-1 mb-3 border border-slate-700">
                                                <TouchableOpacity onPress={() => setSimType('income')} className={`flex-1 py-1.5 rounded-lg items-center ${simType === 'income' ? 'bg-emerald-500' : 'bg-transparent'}`}>
                                                    <Text className={`font-bold text-xs ${simType === 'income' ? 'text-white' : 'text-slate-400'}`}>+ Receita</Text>
                                                </TouchableOpacity>
                                                <TouchableOpacity onPress={() => setSimType('expense')} className={`flex-1 py-1.5 rounded-lg items-center ${simType === 'expense' ? 'bg-rose-500' : 'bg-transparent'}`}>
                                                    <Text className={`font-bold text-xs ${simType === 'expense' ? 'text-white' : 'text-slate-400'}`}>− Despesa</Text>
                                                </TouchableOpacity>
                                            </View>

                                            <View className="flex-row gap-2 mb-3">
                                                <TextInput
                                                    value={simTitle} onChangeText={setSimTitle}
                                                    placeholder="Descrição"
                                                    placeholderTextColor="#475569"
                                                    className="flex-1 bg-slate-800 text-white p-3 rounded-xl border border-slate-700 text-sm"
                                                />
                                                <TextInput
                                                    value={simAmount} onChangeText={setSimAmount}
                                                    placeholder="0,00"
                                                    placeholderTextColor="#475569"
                                                    keyboardType="decimal-pad"
                                                    className="w-1/3 bg-slate-800 text-white p-3 rounded-xl border border-slate-700 text-sm"
                                                />
                                            </View>

                                            <TouchableOpacity
                                                onPress={() => {
                                                    const amt = parseFloat(simAmount.replace(',', '.'));
                                                    if (!simTitle.trim() || isNaN(amt) || amt <= 0) return;
                                                    setSimItems(prev => [...prev, { id: `sim_${Date.now()}`, title: simTitle.trim(), amount: amt, type: simType }]);
                                                    setSimTitle(''); setSimAmount('');
                                                }}
                                                className="bg-indigo-500 py-3 rounded-xl items-center"
                                            >
                                                <Text className="text-white font-bold text-sm">Adicionar à Simulação</Text>
                                            </TouchableOpacity>
                                        </View>

                                        {/* Itens Simulados */}
                                        {simItems.length > 0 && (
                                            <View className="mb-4">
                                                <Text className="text-slate-400 text-[10px] uppercase font-bold mb-3">Itens Simulados (Temporários)</Text>
                                                {simItems.map(item => (
                                                    <View key={item.id} className="flex-row justify-between items-center bg-slate-800 px-4 py-3 rounded-xl mb-2 border border-slate-700">
                                                        <Text className="text-white text-sm font-medium flex-1 mr-2" numberOfLines={1}>{item.title}</Text>
                                                        <Text className={`font-bold text-sm mr-4 ${item.type === 'income' ? 'text-emerald-400' : 'text-rose-400'}`}>
                                                            {item.type === 'income' ? '+' : '-'} R$ {item.amount.toFixed(2).replace('.', ',')}
                                                        </Text>
                                                        <TouchableOpacity onPress={() => setSimItems(prev => prev.filter(i => i.id !== item.id))}>
                                                            <Feather name="trash-2" size={16} color="#ef4444" />
                                                        </TouchableOpacity>
                                                    </View>
                                                ))}
                                            </View>
                                        )}
                                        <View className="h-6" />
                                    </>
                                );
                            })()}
                        </ScrollView>
                    </View>
                </View>
            </Modal>

        </View >
    );
}
