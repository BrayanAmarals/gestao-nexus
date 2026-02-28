import { Feather } from '@expo/vector-icons';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import React, { useEffect, useRef } from 'react';
import { Animated, Platform, TouchableOpacity, View } from 'react-native';

const ICON_MAP: Record<string, keyof typeof Feather.glyphMap> = {
    index: 'grid',
    routine: 'check-circle',
    finance: 'dollar-sign',
    goals: 'target',
    books: 'book-open',
    profile: 'user',
};

const LABEL_MAP: Record<string, string> = {
    index: 'Início',
    routine: 'Rotina',
    finance: 'Finanças',
    goals: 'Metas',
    books: 'Livros',
    profile: 'Perfil',
};

interface TabItemProps {
    routeName: string;
    isFocused: boolean;
    onPress: () => void;
    onLongPress: () => void;
}

function TabItem({ routeName, isFocused, onPress, onLongPress }: TabItemProps) {
    const anim = useRef(new Animated.Value(isFocused ? 1 : 0)).current;

    useEffect(() => {
        Animated.spring(anim, {
            toValue: isFocused ? 1 : 0,
            useNativeDriver: true,
            friction: 8,
            tension: 80,
        }).start();
    }, [isFocused]);

    const iconName = ICON_MAP[routeName] || 'circle';
    const label = LABEL_MAP[routeName] || routeName;

    const pillOpacity = anim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, 1],
    });

    const pillScale = anim.interpolate({
        inputRange: [0, 1],
        outputRange: [0.5, 1],
    });

    const labelOpacity = anim.interpolate({
        inputRange: [0, 0.6, 1],
        outputRange: [0, 0, 1],
    });

    const labelTranslateX = anim.interpolate({
        inputRange: [0, 1],
        outputRange: [-8, 0],
    });

    const iconScale = anim.interpolate({
        inputRange: [0, 1],
        outputRange: [0.9, 1],
    });

    return (
        <TouchableOpacity
            onPress={onPress}
            onLongPress={onLongPress}
            activeOpacity={0.7}
            style={{ alignItems: 'center', justifyContent: 'center', flex: isFocused ? 2 : 1 }}
        >
            <View style={{ alignItems: 'center', justifyContent: 'center', height: 44 }}>
                {/* White pill background — absolutely positioned, animated */}
                <Animated.View
                    style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        backgroundColor: '#ffffff',
                        borderRadius: 22,
                        opacity: pillOpacity,
                        transform: [{ scale: pillScale }],
                    }}
                />

                {/* Icon + Label row */}
                <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 }}>
                    <Animated.View style={{ transform: [{ scale: iconScale }] }}>
                        <Feather
                            name={iconName as any}
                            size={20}
                            color={isFocused ? '#0f172a' : '#94a3b8'}
                        />
                    </Animated.View>

                    {isFocused && (
                        <Animated.Text
                            numberOfLines={1}
                            style={{
                                color: '#0f172a',
                                fontWeight: '700',
                                fontSize: 13,
                                marginLeft: 7,
                                opacity: labelOpacity,
                                transform: [{ translateX: labelTranslateX }],
                            }}
                        >
                            {label}
                        </Animated.Text>
                    )}
                </View>
            </View>
        </TouchableOpacity>
    );
}

export default function FloatingTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
    return (
        <View
            style={{
                position: 'absolute',
                bottom: Platform.OS === 'ios' ? 28 : 16,
                left: 20,
                right: 20,
                height: 64,
                backgroundColor: '#0f172a',
                borderRadius: 32,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-evenly',
                paddingHorizontal: 6,
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 8 },
                shadowOpacity: 0.35,
                shadowRadius: 16,
                elevation: 20,
                borderWidth: 1,
                borderColor: '#1e293b',
            }}
        >
            {state.routes.map((route, index) => {
                const isFocused = state.index === index;

                const onPress = () => {
                    const event = navigation.emit({
                        type: 'tabPress',
                        target: route.key,
                        canPreventDefault: true,
                    });

                    if (!isFocused && !event.defaultPrevented) {
                        navigation.navigate(route.name);
                    }
                };

                const onLongPress = () => {
                    navigation.emit({
                        type: 'tabLongPress',
                        target: route.key,
                    });
                };

                return (
                    <TabItem
                        key={route.key}
                        routeName={route.name}
                        isFocused={isFocused}
                        onPress={onPress}
                        onLongPress={onLongPress}
                    />
                );
            })}
        </View>
    );
}
