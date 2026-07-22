import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useAuth } from '../../hooks/use-auth';
import { supabase } from '../../lib/supabase';

export default function ProfileScreen() {
    const { user } = useAuth();
    const userName = user?.email?.split('@')[0] || 'Usuário';

    const handleLogout = async () => {
        try {
            await supabase.auth.signOut();
            router.replace('/');
        } catch (e) {
            console.error(e);
        }
    };

    return (
        <ScrollView className="flex-1 bg-slate-900 px-6 pt-16">
            <View className="items-center mb-8">
                <View className="w-24 h-24 bg-indigo-500 rounded-full items-center justify-center mb-4" style={{ shadowColor: '#4338ca', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 5, elevation: 5 }}>
                    <Text className="text-white text-4xl font-bold uppercase">{userName.charAt(0)}</Text>
                </View>
                <Text className="text-white text-2xl font-bold capitalize">{userName}</Text>
                <Text className="text-slate-400">{user?.email}</Text>
            </View>

            {/* Configurações */}
            <View className="bg-slate-800 rounded-2xl overflow-hidden mb-8">
                <TouchableOpacity className="flex-row items-center p-4 border-b border-slate-700">
                    <Feather name="target" size={20} color="#6366f1" className="mr-3" />
                    <Text className="text-white text-lg flex-1 ml-3">Minhas Metas</Text>
                    <Feather name="chevron-right" size={20} color="#64748b" />
                </TouchableOpacity>

                <TouchableOpacity className="flex-row items-center p-4 border-b border-slate-700">
                    <Feather name="bell" size={20} color="#6366f1" className="mr-3" />
                    <Text className="text-white text-lg flex-1 ml-3">Notificações</Text>
                    <Feather name="chevron-right" size={20} color="#64748b" />
                </TouchableOpacity>

                <TouchableOpacity className="flex-row items-center p-4">
                    <Feather name="settings" size={20} color="#6366f1" className="mr-3" />
                    <Text className="text-white text-lg flex-1 ml-3">Ajustes do Aplicativo</Text>
                    <Feather name="chevron-right" size={20} color="#64748b" />
                </TouchableOpacity>
            </View>

            <TouchableOpacity
                onPress={handleLogout}
                className="flex-row p-4 rounded-xl items-center justify-center border"
                style={{ backgroundColor: 'rgba(244, 63, 94, 0.1)', borderColor: 'rgba(244, 63, 94, 0.3)' }}
            >
                <Feather name="log-out" size={20} color="#fb7185" className="mr-2" />
                <Text className="text-rose-400 font-bold text-lg">Sair da Conta</Text>
            </TouchableOpacity>
        </ScrollView>
    );
}
