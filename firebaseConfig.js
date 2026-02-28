import { initializeApp } from "firebase/app";
import { initializeAuth, getReactNativePersistence, browserLocalPersistence } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const firebaseConfig = {
    apiKey: "AIzaSyD2yeF9UubrkvN2d_aglfwjJBQl4x9nZ74",
    authDomain: "gestor-nexus.firebaseapp.com",
    projectId: "gestor-nexus",
    storageBucket: "gestor-nexus.firebasestorage.app",
    messagingSenderId: "740968885424",
    appId: "1:740968885424:web:da141e9308028c26581f75"
};

const app = initializeApp(firebaseConfig);

const auth = initializeAuth(app, {
    persistence: Platform.OS === 'web' ? browserLocalPersistence : getReactNativePersistence(AsyncStorage)
});

const db = getFirestore(app);

export { auth, db };
