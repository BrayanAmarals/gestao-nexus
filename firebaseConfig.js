import AsyncStorage from '@react-native-async-storage/async-storage';
import { initializeApp } from "firebase/app";
import { browserLocalPersistence, getReactNativePersistence, initializeAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { Platform } from 'react-native';

const firebaseAppConfig = {
    apiKey: "AIzaSyD2yeF9UubrkvN2d_aglfwjJBQl4x9nZ74",
    authDomain: "gestor-nexus.firebaseapp.com",
    projectId: "gestor-nexus",
    storageBucket: "gestor-nexus.firebasestorage.app",
    messagingSenderId: "740968885424",
    appId: "1:740968885424:web:da141e9308028c26581f75"
};

const firebaseWebConfig = {
    apiKey: "AIzaSyCvcNHh0barYjs3zvvsOzwbEMkWBsXyIbY",
    authDomain: "gestao-nexus-web.firebaseapp.com",
    projectId: "gestao-nexus-web",
    storageBucket: "gestao-nexus-web.firebasestorage.app",
    messagingSenderId: "365839159980",
    appId: "1:365839159980:web:7ae6379c70c177dae30509"
};

const firebaseConfig = Platform.OS === 'web' ? firebaseWebConfig : firebaseAppConfig;

const app = initializeApp(firebaseConfig);

const auth = initializeAuth(app, {
    persistence: Platform.OS === 'web' ? browserLocalPersistence : getReactNativePersistence(AsyncStorage)
});

const db = getFirestore(app);

export { auth, db };
