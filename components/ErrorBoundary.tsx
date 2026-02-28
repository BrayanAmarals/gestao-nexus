import React, { Component, ErrorInfo, ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';

interface Props {
    children?: ReactNode;
}

interface State {
    hasError: boolean;
    error: Error | null;
    errorInfo: ErrorInfo | null;
}

export default class ErrorBoundary extends Component<Props, State> {
    public state: State = {
        hasError: false,
        error: null,
        errorInfo: null
    };

    public static getDerivedStateFromError(error: Error): State {
        return { hasError: true, error, errorInfo: null };
    }

    public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
        console.warn("ErrorBoundary interceptou o loop maldito:", error.name, error.message);
        this.setState({
            error: error,
            errorInfo: errorInfo
        });
    }

    public render() {
        if (this.state.hasError) {
            return (
                <View style={{ flex: 1, backgroundColor: 'red', padding: 20, paddingTop: 50, zIndex: 9999 }}>
                    <Text style={{ color: 'white', fontSize: 20, fontWeight: 'bold' }}>ErrorBoundary Caught:</Text>
                    <ScrollView>
                        <Text style={{ color: 'white', marginTop: 10 }}>{this.state.error ? String(this.state.error) : 'Unknown Error'}</Text>
                        <Text style={{ color: 'white', marginTop: 10 }}>{this.state.errorInfo && this.state.errorInfo.componentStack ? String(this.state.errorInfo.componentStack) : 'No stack trace'}</Text>
                    </ScrollView>
                </View>
            );
        }

        return this.props.children;
    }
}
