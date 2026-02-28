import { router, useRootNavigationState } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { createUserWithEmailAndPassword, onAuthStateChanged, signInWithEmailAndPassword } from 'firebase/auth';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { auth } from '../firebaseConfig';

export default function LoginScreen() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [isLogin, setIsLogin] = useState(true);
    const [isChecking, setIsChecking] = useState(true);

    const rootNavigationState = useRootNavigationState();

    // Verificar se o usuário já está logado
    useEffect(() => {
        if (!rootNavigationState?.key) return;

        const unsubscribe = onAuthStateChanged(auth, (user) => {
            if (user) {
                router.replace('/(tabs)');
            } else {
                setIsChecking(false);
            }
        });
        return unsubscribe;
    }, [rootNavigationState?.key]);

    if (isChecking) {
        return (
            <View className="flex-1 bg-slate-900 justify-center items-center">
                <ActivityIndicator size="large" color="#6366f1" />
            </View>
        );
    }

    // Função para fazer Login
    const handleLogin = async () => {
        if (email === '' || password === '') {
            Alert.alert('Erro', 'Por favor, preencha todos os campos!');
            return;
        }
        setLoading(true);
        try {
            await signInWithEmailAndPassword(auth, email, password);
            // Se der certo, vai para tela principal
            router.replace('/(tabs)');
        } catch (error: any) {
            Alert.alert('Erro no Login', error.message);
        } finally {
            setLoading(false);
        }
    };

    // Função para Cadastrar
    const handleRegister = async () => {
        if (email === '' || password === '') {
            Alert.alert('Erro', 'Por favor, preencha todos os campos!');
            return;
        }
        setLoading(true);
        try {
            await createUserWithEmailAndPassword(auth, email, password);
            Alert.alert('Sucesso', 'Conta criada com sucesso!');
            router.replace('/(tabs)');
        } catch (error: any) {
            Alert.alert('Erro no Cadastro', error.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            className="flex-1 bg-slate-900 justify-center px-8"
        >
            <StatusBar style="light" />

            {/* Cabeçalho */}
            <View className="mb-10 items-center">
                <Text className="text-4xl font-extrabold text-white tracking-widest mb-2">
                    NEXUS
                </Text>
                <Text className="text-slate-400 text-lg">
                    {isLogin ? 'Faça login para continuar' : 'Crie sua conta agora'}
                </Text>
            </View>

            {/* Formulário */}
            <View className="gap-y-4">
                {/* Email */}
                <View className="bg-slate-800 rounded-2xl flex-row items-center px-4">
                    <TextInput
                        placeholder="Seu E-mail"
                        placeholderTextColor="#94a3b8"
                        className="flex-1 py-4 text-white text-base"
                        autoCapitalize="none"
                        keyboardType="email-address"
                        value={email}
                        onChangeText={setEmail}
                    />
                </View>

                {/* Senha */}
                <View className="bg-slate-800 rounded-2xl flex-row items-center px-4">
                    <TextInput
                        placeholder="Sua Senha"
                        placeholderTextColor="#94a3b8"
                        className="flex-1 py-4 text-white text-base"
                        secureTextEntry
                        value={password}
                        onChangeText={setPassword}
                    />
                </View>

                {/* Botão de Ação */}
                <TouchableOpacity
                    onPress={isLogin ? handleLogin : handleRegister}
                    disabled={loading}
                    className="mt-4 py-4 rounded-2xl items-center justify-center bg-indigo-500"
                    style={loading ? { opacity: 0.5 } : {}}
                >
                    {loading ? (
                        <ActivityIndicator color="white" />
                    ) : (
                        <Text className="text-white text-lg font-bold">
                            {isLogin ? 'Entrar' : 'Cadastrar'}
                        </Text>
                    )}
                </TouchableOpacity>

                {/* Alternar modo (Login / Register) */}
                <TouchableOpacity
                    onPress={() => setIsLogin(!isLogin)}
                    className="mt-4 items-center"
                >
                    <Text className="text-slate-400">
                        {isLogin ? 'Não tem uma conta? ' : 'Já tem uma conta? '}
                        <Text className="text-indigo-400 font-bold">
                            {isLogin ? 'Cadastre-se' : 'Faça Login'}
                        </Text>
                    </Text>
                </TouchableOpacity>
            </View>
        </KeyboardAvoidingView>
    );
}
