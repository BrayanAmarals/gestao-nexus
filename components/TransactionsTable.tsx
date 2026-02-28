import { Feather } from '@expo/vector-icons';
import { Picker } from '@react-native-picker/picker';
import React, { useMemo, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';

// Exportando uma interface compatível com o finance.tsx
export interface Transaction {
    id: string;
    title: string;
    description: string;
    amount: number;
    currency: string;
    type: 'income' | 'expense' | 'pot';
    category: string;
    date: string;
    time: string;
    tags: string[];
    recurrenceId?: string;
    potId?: string;
    potTitle?: string;
    installments?: { current: number; total: number };
}

interface TransactionsTableProps {
    transactions: Transaction[];
    onEdit?: (t: Transaction) => void;
    onDelete?: (t: Transaction) => void;
}

const formatBRL = (val: number, cur: string = 'BRL') => {
    let prefix = 'R$';
    if (cur === 'USD') prefix = '$';
    if (cur === 'EUR') prefix = '€';
    return `${prefix} ${val.toFixed(2).replace('.', ',')}`;
}

const formatDateBr = (dateString: string) => {
    if (!dateString) return '';
    const [y, m, d] = dateString.split('-');
    return `${d}/${m}/${y.substring(2)}`;
}

export default function TransactionsTable({ transactions, onEdit, onDelete }: TransactionsTableProps) {
    const [viewMode, setViewMode] = useState<'list' | 'monthly'>('list');

    // Filtros
    const [filterPeriod, setFilterPeriod] = useState('all');
    const [filterType, setFilterType] = useState('all');
    const [filterCategory, setFilterCategory] = useState('all');

    // Ordenação
    const [sortField, setSortField] = useState<'date' | 'title' | 'amount' | 'type' | 'category'>('date');
    const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

    // Categorias únicas p/ dropdown
    const categories = Array.from(new Set(transactions.map(t => t.category).filter(Boolean)));

    const filteredAndSorted = useMemo(() => {
        let result = [...transactions];

        // 1. Filtrar
        if (filterType !== 'all') {
            result = result.filter(t => t.type === filterType);
        }

        if (filterCategory !== 'all') {
            result = result.filter(t => t.category === filterCategory);
        }

        const today = new Date();
        if (filterPeriod === 'daily') {
            const dateStr = today.toISOString().split('T')[0];
            result = result.filter(t => t.date === dateStr);
        } else if (filterPeriod === 'weekly') {
            const lastWeek = new Date(today);
            lastWeek.setDate(today.getDate() - 7);
            const refStr = lastWeek.toISOString().split('T')[0];
            result = result.filter(t => t.date >= refStr);
        } else if (filterPeriod === 'monthly') {
            const thisMonth = today.toISOString().substring(0, 7);
            result = result.filter(t => t.date.startsWith(thisMonth));
        } else if (filterPeriod === 'yearly') {
            const thisYear = today.getFullYear().toString();
            result = result.filter(t => t.date.startsWith(thisYear));
        }

        // 2. Ordenar
        result.sort((a, b) => {
            let aVal: any = a[sortField] || '';
            let bVal: any = b[sortField] || '';

            if (sortField === 'amount') {
                aVal = Number(aVal);
                bVal = Number(bVal);
            } else {
                aVal = String(aVal).toLowerCase();
                bVal = String(bVal).toLowerCase();
            }

            if (aVal < bVal) return sortOrder === 'asc' ? -1 : 1;
            if (aVal > bVal) return sortOrder === 'asc' ? 1 : -1;
            return 0;
        });

        return result;
    }, [transactions, filterPeriod, filterType, filterCategory, sortField, sortOrder]);

    const handleSort = (field: 'date' | 'title' | 'amount' | 'type' | 'category') => {
        if (sortField === field) {
            setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
        } else {
            setSortField(field);
            setSortOrder('asc'); // começa ASC se mudar de coluna
        }
    };

    const renderHeader = () => (
        <View className="flex-row items-center border-b border-slate-600 pb-2 mb-2 w-full">
            <TouchableOpacity onPress={() => handleSort('date')} className="w-[55px] flex-row items-center">
                <Text className="text-slate-400 font-bold text-[10px] uppercase">Data</Text>
                {sortField === 'date' && <Feather name={sortOrder === 'asc' ? 'chevron-up' : 'chevron-down'} size={12} color="#818cf8" />}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => handleSort('title')} className="flex-1 flex-row items-center pr-2">
                <Text className="text-slate-400 font-bold text-[10px] uppercase">Título</Text>
                {sortField === 'title' && <Feather name={sortOrder === 'asc' ? 'chevron-up' : 'chevron-down'} size={12} color="#818cf8" />}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => handleSort('category')} className="w-[65px] flex-row items-center">
                <Text className="text-slate-400 font-bold text-[10px] uppercase">Categ.</Text>
                {sortField === 'category' && <Feather name={sortOrder === 'asc' ? 'chevron-up' : 'chevron-down'} size={12} color="#818cf8" />}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => handleSort('type')} className="w-[28px] flex-row items-center">
                <Text className="text-slate-400 font-bold text-[10px] uppercase">Tp.</Text>
                {sortField === 'type' && <Feather name={sortOrder === 'asc' ? 'chevron-up' : 'chevron-down'} size={12} color="#818cf8" />}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => handleSort('amount')} className={`flex-row items-center justify-end ${onEdit || onDelete ? 'w-[65px]' : 'w-[70px]'}`}>
                <Text className="text-slate-400 font-bold text-[10px] uppercase mr-1">Valor</Text>
                {sortField === 'amount' && <Feather name={sortOrder === 'asc' ? 'chevron-up' : 'chevron-down'} size={12} color="#818cf8" />}
            </TouchableOpacity>
            {(onEdit || onDelete) && (
                <View className="w-[50px] ml-2 items-end">
                    <Text className="text-slate-400 font-bold text-[10px] uppercase">Ações</Text>
                </View>
            )}
        </View>
    );

    const renderRow = (t: Transaction, index: number) => (
        <View key={t.id || index} className="flex-row items-center py-3 border-b border-slate-700/50 w-full">
            <View className="w-[55px]">
                <Text className="text-slate-300 text-xs">{formatDateBr(t.date)}</Text>
                {t.time && <Text className="text-slate-500 text-[9px]">{t.time}</Text>}
            </View>
            <View className="flex-1 pr-2">
                <View className="flex-row items-center">
                    <Text className="text-white text-sm font-medium mr-1" numberOfLines={1} style={{ flexShrink: 1 }}>{t.title}</Text>
                    {t.recurrenceId && !t.installments && <Feather name="repeat" size={10} color="#818cf8" />}
                </View>
                {t.tags && t.tags.length > 0 && (
                    <Text className="text-slate-500 text-[10px]" numberOfLines={1}>{t.tags.join(', ')}</Text>
                )}
                {t.installments && (
                    <View className="mt-1">
                        <View className="flex-row justify-between items-center mb-0.5">
                            <Text className="text-indigo-300 text-[9px] font-bold">Parcela {t.installments.current}/{t.installments.total}</Text>
                        </View>
                        <View className="h-1 bg-slate-700 rounded-full w-full overflow-hidden">
                            <View
                                className="h-1 bg-indigo-500 rounded-full"
                                style={{ width: `${(t.installments.current / t.installments.total) * 100}%` }}
                            />
                        </View>
                    </View>
                )}
            </View>
            <Text className="w-[65px] text-slate-400 text-xs" numberOfLines={1}>{t.category}</Text>
            <View className="w-[28px]">
                <View className="px-1.5 py-0.5 rounded self-start border" style={{
                    backgroundColor: t.type === 'income' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(244, 63, 94, 0.1)',
                    borderColor: t.type === 'income' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(244, 63, 94, 0.2)'
                }}>
                    <Text className={`text-[10px] font-bold ${t.type === 'income' ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {t.type === 'income' ? '+' : '-'}
                    </Text>
                </View>
            </View>
            <Text className={`text-right font-bold text-xs ${t.type === 'income' ? 'text-emerald-400' : 'text-rose-400'} ${onEdit || onDelete ? 'w-[65px]' : 'w-[70px]'}`} numberOfLines={1}>
                {t.type === 'expense' ? '-' : '+'}{formatBRL(t.amount, t.currency || 'BRL')}
            </Text>
            {(onEdit || onDelete) && (
                <View className="w-[50px] ml-2 flex-row justify-end space-x-2">
                    {onEdit && (
                        <TouchableOpacity onPress={() => onEdit(t)} className="bg-slate-700 w-6 h-6 rounded items-center justify-center mr-1">
                            <Feather name="edit-2" size={10} color="#94a3b8" />
                        </TouchableOpacity>
                    )}
                    {onDelete && (
                        <TouchableOpacity onPress={() => onDelete(t)} className="bg-rose-500/20 w-6 h-6 rounded items-center justify-center border border-rose-500/30">
                            <Feather name="trash-2" size={10} color="#fb7185" />
                        </TouchableOpacity>
                    )}
                </View>
            )}
        </View>
    );

    const renderMonthlyGroups = () => {
        const groups: Record<string, Transaction[]> = {};
        filteredAndSorted.forEach(t => {
            const ym = t.date.substring(0, 7);
            if (!groups[ym]) groups[ym] = [];
            groups[ym].push(t);
        });

        // Pega as chaves ordenadas do mais recente pro mais antigo (Top 10 meses de limite visível)
        const sortedYMs = Object.keys(groups).sort().reverse().slice(0, 10);

        if (sortedYMs.length === 0) {
            return <Text className="text-slate-400 py-6 text-center">Nenhum registro encontrado.</Text>
        }

        return sortedYMs.map(ym => {
            const [year, monthStr] = ym.split('-');
            const monthNames = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
            const monthName = monthNames[parseInt(monthStr, 10) - 1];

            return (
                <View key={ym} className="mb-6 bg-slate-800 rounded-3xl p-5 border border-slate-700 shadow-xl overflow-hidden">
                    <Text className="text-white text-lg font-bold mb-4">{monthName} {year}</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        <View className="w-full">
                            {renderHeader()}
                            {groups[ym].map((t, index) => renderRow(t, index))}
                        </View>
                    </ScrollView>
                </View>
            );
        });
    };

    return (
        <View className="mb-12 mt-4">
            {/* Header / Tabs */}
            <View className="flex-row justify-between items-center mb-6">
                <Text className="text-white text-xl font-bold">Relatório da Conta</Text>
                <View className="flex-row bg-slate-800 rounded-xl p-1 border border-slate-700">
                    <TouchableOpacity onPress={() => setViewMode('list')} className={`px-4 py-2 rounded-lg ${viewMode === 'list' ? 'bg-indigo-500' : 'bg-transparent'}`}>
                        <Text className={viewMode === 'list' ? 'text-white font-bold text-xs' : 'text-slate-400 text-xs'}>Lista</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setViewMode('monthly')} className={`px-4 py-2 rounded-lg ${viewMode === 'monthly' ? 'bg-indigo-500' : 'bg-transparent'}`}>
                        <Text className={viewMode === 'monthly' ? 'text-white font-bold text-xs' : 'text-slate-400 text-xs'}>Por Mês</Text>
                    </TouchableOpacity>
                </View>
            </View>

            {/* Fila de Filtros Estilizada */}
            <View className="bg-slate-800 rounded-3xl p-5 mb-6 border border-slate-700 shadow-md">
                <View className="flex-row items-center mb-3">
                    <Feather name="filter" size={16} color="#94a3b8" />
                    <Text className="text-slate-400 font-bold ml-2 uppercase text-xs">Afinar Resultados</Text>
                </View>

                <View className="flex-row flex-wrap justify-between">
                    <View className="w-[48%] mb-4">
                        <Text className="text-slate-500 text-[10px] uppercase ml-1 mb-1 font-bold">Período</Text>
                        <View className="bg-slate-900 border border-slate-700/50 rounded-xl overflow-hidden h-12 justify-center">
                            <Picker selectedValue={filterPeriod} style={{ color: '#fff' }} dropdownIconColor="#94a3b8" onValueChange={setFilterPeriod}>
                                <Picker.Item label="Sempre" value="all" />
                                <Picker.Item label="Apenas Hoje" value="daily" />
                                <Picker.Item label="Últimos 7 Dias" value="weekly" />
                                <Picker.Item label="Mês Atual" value="monthly" />
                                <Picker.Item label="Ano Atual" value="yearly" />
                            </Picker>
                        </View>
                    </View>

                    <View className="w-[48%] mb-4">
                        <Text className="text-slate-500 text-[10px] uppercase ml-1 mb-1 font-bold">Tipo Movimento</Text>
                        <View className="bg-slate-900 border border-slate-700/50 rounded-xl overflow-hidden h-12 justify-center">
                            <Picker selectedValue={filterType} style={{ color: '#fff' }} dropdownIconColor="#94a3b8" onValueChange={setFilterType}>
                                <Picker.Item label="Todos (Desp+Rec)" value="all" />
                                <Picker.Item label="Apenas Receitas" value="income" />
                                <Picker.Item label="Apenas Despesas" value="expense" />
                            </Picker>
                        </View>
                    </View>

                    <View className="w-full">
                        <Text className="text-slate-500 text-[10px] uppercase ml-1 mb-1 font-bold">Buscar por Categoria</Text>
                        <View className="bg-slate-900 border border-slate-700/50 rounded-xl overflow-hidden h-12 justify-center">
                            <Picker selectedValue={filterCategory} style={{ color: '#fff' }} dropdownIconColor="#94a3b8" onValueChange={setFilterCategory}>
                                <Picker.Item label="Ignorar Categoria (Todas)" value="all" />
                                {categories.map(c => <Picker.Item key={c} label={c} value={c} />)}
                            </Picker>
                        </View>
                    </View>
                </View>
            </View>

            {/* Corpo da Tabela */}
            {viewMode === 'list' ? (
                <View className="bg-slate-800 rounded-3xl p-5 border border-slate-700 shadow-xl overflow-hidden">
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        <View className="w-full">
                            {renderHeader()}
                            {filteredAndSorted.length > 0 ? (
                                filteredAndSorted.map((t, index) => renderRow(t, index))
                            ) : (
                                <Text className="text-slate-400 py-6 w-full text-center">Nenhuma transação atende aos filtros atuais.</Text>
                            )}
                        </View>
                    </ScrollView>
                </View>
            ) : (
                renderMonthlyGroups()
            )}
        </View>
    );
}
