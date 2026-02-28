import { Feather } from '@expo/vector-icons';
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
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Dimensions,
    Image,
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

// ─── Types ───
interface Book {
    id: string;
    userId: string;
    title: string;
    author: string;
    genre: string;
    totalPages: number;
    currentPage: number;
    status: 'reading' | 'want' | 'done';
    rating: number;
    review: string;
    startDate: string;
    finishDate: string;
    createdAt: string;
    favorite: boolean;
    coverUrl: string;
}

interface GoogleBookResult {
    id: string;
    title: string;
    authors: string[];
    pageCount: number;
    categories: string[];
    thumbnail: string;
    description: string;
    publishedDate: string;
}

type TabType = 'reading' | 'want' | 'done';

// ─── Helpers ───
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

const GENRES = [
    'Ficção', 'Não-ficção', 'Autoajuda', 'Negócios', 'Finanças',
    'Biografia', 'Fantasia', 'Sci-fi', 'Romance', 'Terror',
    'História', 'Filosofia', 'Psicologia', 'Tecnologia', 'Educação', 'Outro',
];

const BOOK_COLORS = [
    '#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f59e0b',
    '#10b981', '#06b6d4', '#3b82f6', '#f97316', '#84cc16',
];

function getBookColor(title: string) {
    let hash = 0;
    for (let i = 0; i < title.length; i++) hash = title.charCodeAt(i) + ((hash << 5) - hash);
    return BOOK_COLORS[Math.abs(hash) % BOOK_COLORS.length];
}

// ─── Main ───
export default function BooksScreen() {
    const user = auth.currentUser;
    const [books, setBooks] = useState<Book[]>([]);
    const [activeTab, setActiveTab] = useState<TabType>('reading');
    const [searchVisible, setSearchVisible] = useState(false);
    const [searchText, setSearchText] = useState('');
    const [statsExpanded, setStatsExpanded] = useState(false);

    // Modals
    const [bookModalVisible, setBookModalVisible] = useState(false);
    const [editingBook, setEditingBook] = useState<Book | null>(null);
    const [detailBook, setDetailBook] = useState<Book | null>(null);
    const [progressModalVisible, setProgressModalVisible] = useState(false);
    const [progressBook, setProgressBook] = useState<Book | null>(null);
    const [progressInput, setProgressInput] = useState('');
    const [ratingModalVisible, setRatingModalVisible] = useState(false);
    const [ratingBook, setRatingBook] = useState<Book | null>(null);
    const [ratingValue, setRatingValue] = useState(0);
    const [reviewText, setReviewText] = useState('');

    // Book search (Google Books API)
    const [addModalStep, setAddModalStep] = useState<'search' | 'form'>('search');
    const [apiSearchText, setApiSearchText] = useState('');
    const [apiResults, setApiResults] = useState<GoogleBookResult[]>([]);
    const [apiLoading, setApiLoading] = useState(false);
    const searchDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Book form
    const [formTitle, setFormTitle] = useState('');
    const [formAuthor, setFormAuthor] = useState('');
    const [formGenre, setFormGenre] = useState('');
    const [formTotalPages, setFormTotalPages] = useState('');
    const [formStatus, setFormStatus] = useState<TabType>('want');
    const [formCoverUrl, setFormCoverUrl] = useState('');

    // ─── Data Loading ───
    useEffect(() => {
        if (!user) return;
        const q = query(collection(db, 'books'), where('userId', '==', user.uid));
        const unsub = onSnapshot(q, (snap) => {
            const b: Book[] = [];
            snap.forEach(d => b.push({ id: d.id, ...d.data() } as Book));
            b.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
            setBooks(b);
        });
        return () => unsub();
    }, [user]);

    // ─── Counts ───
    const readingBooks = useMemo(() => books.filter(b => b.status === 'reading'), [books]);
    const wantBooks = useMemo(() => books.filter(b => b.status === 'want'), [books]);
    const doneBooks = useMemo(() => books.filter(b => b.status === 'done'), [books]);
    const totalPagesRead = useMemo(() => {
        return books.reduce((sum, b) => sum + (b.status === 'done' ? (b.totalPages || 0) : (b.currentPage || 0)), 0);
    }, [books]);

    // ─── Filtered books ───
    const filteredBooks = useMemo(() => {
        let list = activeTab === 'reading' ? readingBooks : activeTab === 'want' ? wantBooks : doneBooks;
        if (searchText.trim()) {
            const s = searchText.toLowerCase();
            list = list.filter(b => b.title.toLowerCase().includes(s) || b.author.toLowerCase().includes(s));
        }
        return list;
    }, [activeTab, readingBooks, wantBooks, doneBooks, searchText]);

    // ─── Book Search API ───
    const searchBooks = useCallback(async (q: string) => {
        if (!q.trim() || q.trim().length < 2) {
            setApiResults([]);
            return;
        }
        setApiLoading(true);
        try {
            const encoded = encodeURIComponent(q.trim());
            // Try Open Library first (more reliable, no rate limits)
            const olUrl = 'https://openlibrary.org/search.json?q=' + encoded + '&limit=10&fields=key,title,author_name,first_publish_year,number_of_pages_median,subject,cover_i';
            console.log('[BookSearch] Searching Open Library:', olUrl);
            const olRes = await fetch(olUrl);
            const olData = await olRes.json();
            console.log('[BookSearch] Open Library found:', olData.numFound);

            if (olData.docs && olData.docs.length > 0) {
                const results: GoogleBookResult[] = olData.docs.map((d: any) => {
                    const coverId = d.cover_i;
                    const thumb = coverId
                        ? 'https://covers.openlibrary.org/b/id/' + String(coverId) + '-M.jpg'
                        : '';
                    const subjects: string[] = d.subject ? d.subject.slice(0, 3) : [];
                    return {
                        id: d.key || String(Math.random()),
                        title: d.title || '',
                        authors: d.author_name || [],
                        pageCount: d.number_of_pages_median || 0,
                        categories: subjects,
                        thumbnail: thumb,
                        description: '',
                        publishedDate: d.first_publish_year ? String(d.first_publish_year) : '',
                    };
                });
                setApiResults(results);
            } else {
                // Fallback to Google Books
                console.log('[BookSearch] No Open Library results, trying Google Books...');
                const gUrl = 'https://www.googleapis.com/books/v1/volumes?q=' + encoded + '&maxResults=10&printType=books';
                const gRes = await fetch(gUrl);
                const gData = await gRes.json();
                if (gData.items && gData.items.length > 0) {
                    const results: GoogleBookResult[] = gData.items.map((item: any) => {
                        const info = item.volumeInfo || {};
                        let thumb = '';
                        if (info.imageLinks) {
                            thumb = info.imageLinks.thumbnail || info.imageLinks.smallThumbnail || '';
                            if (thumb.startsWith('http:')) {
                                thumb = thumb.replace('http:', 'https:');
                            }
                        }
                        return {
                            id: item.id,
                            title: info.title || '',
                            authors: info.authors || [],
                            pageCount: info.pageCount || 0,
                            categories: info.categories || [],
                            thumbnail: thumb,
                            description: info.description || '',
                            publishedDate: info.publishedDate || '',
                        };
                    });
                    setApiResults(results);
                } else {
                    setApiResults([]);
                }
            }
        } catch (e) {
            console.error('[BookSearch] Error:', e);
            setApiResults([]);
        } finally {
            setApiLoading(false);
        }
    }, []);

    const handleApiSearchChange = (text: string) => {
        setApiSearchText(text);
        if (searchDebounce.current) clearTimeout(searchDebounce.current);
        searchDebounce.current = setTimeout(() => {
            searchBooks(text);
        }, 500);
    };

    const selectApiBook = (result: GoogleBookResult) => {
        setFormTitle(result.title);
        setFormAuthor(result.authors.join(', '));
        setFormTotalPages(result.pageCount ? String(result.pageCount) : '');
        setFormCoverUrl(result.thumbnail);
        // Try to map category
        if (result.categories.length > 0) {
            const cat = result.categories[0].toLowerCase();
            const genreMap: Record<string, string> = {
                'fiction': 'Ficção', 'novel': 'Ficção', 'romance': 'Romance',
                'self-help': 'Autoajuda', 'business': 'Negócios', 'finance': 'Finanças',
                'biography': 'Biografia', 'fantasy': 'Fantasia', 'science fiction': 'Sci-fi',
                'horror': 'Terror', 'history': 'História', 'philosophy': 'Filosofia',
                'psychology': 'Psicologia', 'technology': 'Tecnologia', 'education': 'Educação',
                'nonfiction': 'Não-ficção', 'non-fiction': 'Não-ficção',
            };
            let matched = '';
            for (const [key, val] of Object.entries(genreMap)) {
                if (cat.includes(key)) { matched = val; break; }
            }
            setFormGenre(matched);
        } else {
            setFormGenre('');
        }
        setAddModalStep('form');
    };

    // ─── CRUD ───
    const openBookModal = (book?: Book) => {
        if (book) {
            setEditingBook(book);
            setFormTitle(book.title);
            setFormAuthor(book.author);
            setFormGenre(book.genre || '');
            setFormTotalPages(book.totalPages ? String(book.totalPages) : '');
            setFormStatus(book.status);
            setFormCoverUrl(book.coverUrl || '');
            setAddModalStep('form');
        } else {
            setEditingBook(null);
            setFormTitle('');
            setFormAuthor('');
            setFormGenre('');
            setFormTotalPages('');
            setFormCoverUrl('');
            setFormStatus(activeTab === 'done' ? 'done' : activeTab === 'reading' ? 'reading' : 'want');
            setApiSearchText('');
            setApiResults([]);
            setAddModalStep('search');
        }
        setBookModalVisible(true);
    };

    const handleSaveBook = async () => {
        if (!user || !formTitle.trim()) return;
        const data: any = {
            userId: user.uid,
            title: formTitle.trim(),
            author: formAuthor.trim(),
            genre: formGenre,
            totalPages: parseInt(formTotalPages) || 0,
            status: formStatus,
            coverUrl: formCoverUrl || '',
        };

        try {
            if (editingBook) {
                await updateDoc(doc(db, 'books', editingBook.id), data);
            } else {
                data.currentPage = 0;
                data.rating = 0;
                data.review = '';
                data.startDate = formStatus === 'reading' ? getLocalYYYYMMDD(new Date()) : '';
                data.finishDate = formStatus === 'done' ? getLocalYYYYMMDD(new Date()) : '';
                data.createdAt = getLocalYYYYMMDD(new Date());
                data.favorite = false;
                await addDoc(collection(db, 'books'), data);
            }
            setBookModalVisible(false);
        } catch (e) {
            Alert.alert('Erro', 'Não foi possível salvar o livro.');
        }
    };

    const handleDeleteBook = (book: Book) => {
        Alert.alert('Excluir livro', `Excluir "${book.title}"?`, [
            { text: 'Cancelar', style: 'cancel' },
            {
                text: 'Excluir', style: 'destructive', onPress: async () => {
                    try {
                        await deleteDoc(doc(db, 'books', book.id));
                        if (detailBook?.id === book.id) setDetailBook(null);
                    } catch (e) {
                        Alert.alert('Erro', 'Não foi possível excluir.');
                    }
                }
            }
        ]);
    };

    const handleStartReading = async (book: Book) => {
        try {
            await updateDoc(doc(db, 'books', book.id), {
                status: 'reading',
                startDate: getLocalYYYYMMDD(new Date()),
            });
        } catch (e) {
            Alert.alert('Erro', 'Não foi possível atualizar.');
        }
    };

    const handleFinishBook = (book: Book) => {
        setRatingBook(book);
        setRatingValue(book.rating || 0);
        setReviewText(book.review || '');
        setRatingModalVisible(true);
    };

    const handleSaveRating = async () => {
        if (!ratingBook) return;
        try {
            await updateDoc(doc(db, 'books', ratingBook.id), {
                status: 'done',
                rating: ratingValue,
                review: reviewText.trim(),
                finishDate: getLocalYYYYMMDD(new Date()),
                currentPage: ratingBook.totalPages || ratingBook.currentPage,
            });
            setRatingModalVisible(false);
            if (detailBook?.id === ratingBook.id) {
                setDetailBook({ ...ratingBook, status: 'done', rating: ratingValue, review: reviewText.trim() });
            }
        } catch (e) {
            Alert.alert('Erro', 'Não foi possível salvar.');
        }
    };

    const handleToggleFavorite = async (book: Book) => {
        try {
            await updateDoc(doc(db, 'books', book.id), { favorite: !book.favorite });
        } catch (e) { }
    };

    // ─── Progress ───
    const openProgressModal = (book: Book) => {
        setProgressBook(book);
        setProgressInput('');
        setProgressModalVisible(true);
    };

    const handleSaveProgress = async (directPage?: number) => {
        if (!progressBook) return;
        let newPage = 0;
        if (directPage !== undefined) {
            newPage = directPage;
        } else {
            newPage = parseInt(progressInput) || 0;
        }
        if (newPage < 0) newPage = 0;
        const maxPage = progressBook.totalPages || 9999;
        newPage = Math.min(newPage, maxPage);

        const updates: any = { currentPage: newPage };
        if (newPage >= maxPage && maxPage > 0) {
            // Auto finish
            setProgressModalVisible(false);
            handleFinishBook({ ...progressBook, currentPage: newPage });
            return;
        }

        try {
            await updateDoc(doc(db, 'books', progressBook.id), updates);
            setProgressModalVisible(false);
        } catch (e) {
            Alert.alert('Erro', 'Não foi possível atualizar.');
        }
    };

    // ─── Render: Stats Card ───
    const renderStatsCard = () => {
        // Compute analytics
        const MONTH_LABELS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
        const currentYear = new Date().getFullYear();

        // Books completed per month (current year)
        const booksPerMonth = Array(12).fill(0);
        doneBooks.forEach(b => {
            if (b.finishDate) {
                const parts = b.finishDate.split('-');
                if (parseInt(parts[0]) === currentYear) {
                    booksPerMonth[parseInt(parts[1]) - 1]++;
                }
            }
        });
        const maxBooksMonth = Math.max(...booksPerMonth, 1);

        // Pages per month (current year)
        const pagesPerMonth = Array(12).fill(0);
        doneBooks.forEach(b => {
            if (b.finishDate && b.totalPages) {
                const parts = b.finishDate.split('-');
                if (parseInt(parts[0]) === currentYear) {
                    pagesPerMonth[parseInt(parts[1]) - 1] += b.totalPages;
                }
            }
        });
        const maxPagesMonth = Math.max(...pagesPerMonth, 1);

        // Rating distribution
        const ratingDist = [0, 0, 0, 0, 0]; // index 0 = 1 star, index 4 = 5 stars
        doneBooks.forEach(b => {
            if (b.rating >= 1 && b.rating <= 5) ratingDist[b.rating - 1]++;
        });
        const maxRating = Math.max(...ratingDist, 1);

        // Average pages per day (days since first book start)
        const startDates = books.filter(b => b.startDate).map(b => new Date(b.startDate).getTime());
        const firstDate = startDates.length > 0 ? Math.min(...startDates) : Date.now();
        const daysSinceFirst = Math.max(1, Math.ceil((Date.now() - firstDate) / (1000 * 60 * 60 * 24)));
        const avgPagesDay = totalPagesRead > 0 ? Math.round(totalPagesRead / daysSinceFirst) : 0;
        const avgPagesMonth = totalPagesRead > 0 ? Math.round((totalPagesRead / daysSinceFirst) * 30) : 0;

        // Average rating
        const ratedBooks = doneBooks.filter(b => b.rating > 0);
        const avgRating = ratedBooks.length > 0 ? (ratedBooks.reduce((s, b) => s + b.rating, 0) / ratedBooks.length).toFixed(1) : '-';

        // Genres breakdown
        const genreCount: Record<string, number> = {};
        books.forEach(b => {
            if (b.genre) genreCount[b.genre] = (genreCount[b.genre] || 0) + 1;
        });
        const genreEntries = Object.entries(genreCount).sort((a, b) => b[1] - a[1]).slice(0, 5);
        const maxGenre = genreEntries.length > 0 ? genreEntries[0][1] : 1;

        return (
            <View className="mx-5 mb-5">
                <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => setStatsExpanded(!statsExpanded)}
                    className={`bg-slate-800 rounded-3xl p-5 border ${statsExpanded ? 'border-indigo-600/50' : 'border-slate-700'}`}
                    style={{ shadowColor: '#6366f1', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 12, elevation: 6 }}
                >
                    <View className="flex-row items-center justify-between">
                        <View className="items-center flex-1">
                            <Text className="text-indigo-400 text-3xl font-black">{String(books.length)}</Text>
                            <Text className="text-slate-500 text-[10px] font-bold mt-0.5">{'Total'}</Text>
                        </View>
                        <View className="w-px h-10 bg-slate-700" />
                        <View className="items-center flex-1">
                            <Text className="text-emerald-400 text-3xl font-black">{String(doneBooks.length)}</Text>
                            <Text className="text-slate-500 text-[10px] font-bold mt-0.5">{'Lidos'}</Text>
                        </View>
                        <View className="w-px h-10 bg-slate-700" />
                        <View className="items-center flex-1">
                            <Text className="text-amber-400 text-3xl font-black">{String(readingBooks.length)}</Text>
                            <Text className="text-slate-500 text-[10px] font-bold mt-0.5">{'Lendo'}</Text>
                        </View>
                        <View className="w-px h-10 bg-slate-700" />
                        <View className="items-center flex-1">
                            <Text className="text-cyan-400 text-3xl font-black">{totalPagesRead > 999 ? String(Math.round(totalPagesRead / 1000)) + 'k' : String(totalPagesRead)}</Text>
                            <Text className="text-slate-500 text-[10px] font-bold mt-0.5">{'Páginas'}</Text>
                        </View>
                    </View>

                    {/* Expand indicator */}
                    <View className="items-center mt-2">
                        <Feather name={statsExpanded ? 'chevron-up' : 'chevron-down'} size={16} color={statsExpanded ? '#6366f1' : '#475569'} />
                    </View>
                </TouchableOpacity>

                {/* ─── Expanded Analytics ─── */}
                {statsExpanded && (
                    <View className="bg-slate-800 rounded-3xl mt-2 p-5 border border-slate-700" style={{ gap: 20 }}>

                        {/* ── Quick Stats Grid ── */}
                        <View>
                            <Text className="text-white text-sm font-black mb-3">{'📊 Resumo'}</Text>
                            <View className="flex-row flex-wrap" style={{ gap: 8 }}>
                                {[
                                    { label: 'Páginas/dia', value: String(avgPagesDay), color: 'text-cyan-400', bg: 'bg-cyan-900/20' },
                                    { label: 'Páginas/mês', value: String(avgPagesMonth), color: 'text-blue-400', bg: 'bg-blue-900/20' },
                                    { label: 'Nota média', value: String(avgRating), color: 'text-yellow-400', bg: 'bg-yellow-900/20' },
                                    { label: 'Quero ler', value: String(wantBooks.length), color: 'text-slate-400', bg: 'bg-slate-700/40' },
                                ].map((s, i) => (
                                    <View key={i} className={`flex-1 min-w-[45%] ${s.bg} rounded-xl p-3`}>
                                        <Text className={`${s.color} text-xl font-black`}>{s.value}</Text>
                                        <Text className="text-slate-500 text-[9px] font-bold mt-0.5">{s.label}</Text>
                                    </View>
                                ))}
                            </View>
                        </View>

                        {/* ── Books Per Month Chart ── */}
                        <View>
                            <Text className="text-white text-sm font-black mb-3">{'📚 Livros concluídos por mês (' + String(currentYear) + ')'}</Text>
                            <View className="flex-row items-end justify-between" style={{ height: 80, gap: 3 }}>
                                {booksPerMonth.map((count, i) => (
                                    <View key={i} className="flex-1 items-center">
                                        {count > 0 && (
                                            <Text className="text-emerald-400 text-[8px] font-black mb-0.5">{String(count)}</Text>
                                        )}
                                        <View
                                            className={`w-full rounded-t-md ${count > 0 ? 'bg-emerald-500' : 'bg-slate-700/40'}`}
                                            style={{ height: count > 0 ? Math.max(8, (count / maxBooksMonth) * 60) : 4 }}
                                        />
                                        <Text className="text-slate-600 text-[7px] font-bold mt-1">{MONTH_LABELS[i]}</Text>
                                    </View>
                                ))}
                            </View>
                        </View>

                        {/* ── Pages Per Month Chart ── */}
                        <View>
                            <Text className="text-white text-sm font-black mb-3">{'📄 Páginas lidas por mês (' + String(currentYear) + ')'}</Text>
                            <View className="flex-row items-end justify-between" style={{ height: 80, gap: 3 }}>
                                {pagesPerMonth.map((count, i) => (
                                    <View key={i} className="flex-1 items-center">
                                        {count > 0 && (
                                            <Text className="text-cyan-400 text-[7px] font-black mb-0.5">{count > 999 ? String(Math.round(count / 1000)) + 'k' : String(count)}</Text>
                                        )}
                                        <View
                                            className={`w-full rounded-t-md ${count > 0 ? 'bg-cyan-500' : 'bg-slate-700/40'}`}
                                            style={{ height: count > 0 ? Math.max(8, (count / maxPagesMonth) * 60) : 4 }}
                                        />
                                        <Text className="text-slate-600 text-[7px] font-bold mt-1">{MONTH_LABELS[i]}</Text>
                                    </View>
                                ))}
                            </View>
                        </View>

                        {/* ── Rating Distribution ── */}
                        <View>
                            <Text className="text-white text-sm font-black mb-3">{'⭐ Distribuição de notas'}</Text>
                            <View style={{ gap: 6 }}>
                                {[5, 4, 3, 2, 1].map(star => (
                                    <View key={star} className="flex-row items-center" style={{ gap: 8 }}>
                                        <View className="flex-row items-center" style={{ width: 32 }}>
                                            <Text className="text-yellow-400 text-xs font-black">{String(star)}</Text>
                                            <Feather name="star" size={10} color="#fbbf24" style={{ marginLeft: 2 }} />
                                        </View>
                                        <View className="flex-1 h-3 bg-slate-700/40 rounded-full overflow-hidden">
                                            <View
                                                className="h-full rounded-full bg-yellow-500"
                                                style={{ width: ratingDist[star - 1] > 0 ? `${(ratingDist[star - 1] / maxRating) * 100}%` : '0%' }}
                                            />
                                        </View>
                                        <Text className="text-slate-500 text-[10px] font-bold" style={{ width: 20, textAlign: 'right' }}>
                                            {String(ratingDist[star - 1])}
                                        </Text>
                                    </View>
                                ))}
                            </View>
                        </View>

                        {/* ── Top Genres ── */}
                        {genreEntries.length > 0 && (
                            <View>
                                <Text className="text-white text-sm font-black mb-3">{'🏷️ Gêneros mais lidos'}</Text>
                                <View style={{ gap: 6 }}>
                                    {genreEntries.map(([genre, count], i) => (
                                        <View key={genre} className="flex-row items-center" style={{ gap: 8 }}>
                                            <Text className="text-slate-400 text-[10px] font-bold" style={{ width: 80 }} numberOfLines={1}>{genre}</Text>
                                            <View className="flex-1 h-3 bg-slate-700/40 rounded-full overflow-hidden">
                                                <View
                                                    className="h-full rounded-full"
                                                    style={{
                                                        width: `${(count / maxGenre) * 100}%`,
                                                        backgroundColor: ['#6366f1', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981'][i] || '#6366f1',
                                                    }}
                                                />
                                            </View>
                                            <Text className="text-slate-500 text-[10px] font-bold" style={{ width: 20, textAlign: 'right' }}>
                                                {String(count)}
                                            </Text>
                                        </View>
                                    ))}
                                </View>
                            </View>
                        )}
                    </View>
                )}
            </View>
        );
    };

    // ─── Render: Tabs ───
    const renderTabs = () => {
        const tabs: { key: TabType; label: string; count: number; icon: string }[] = [
            { key: 'reading', label: 'Lendo', count: readingBooks.length, icon: 'book-open' },
            { key: 'want', label: 'Quero Ler', count: wantBooks.length, icon: 'bookmark' },
            { key: 'done', label: 'Lidos', count: doneBooks.length, icon: 'check-circle' },
        ];

        return (
            <View className="flex-row mx-5 mb-4" style={{ gap: 8 }}>
                {tabs.map(t => (
                    <TouchableOpacity
                        key={t.key}
                        onPress={() => setActiveTab(t.key)}
                        className={`flex-1 py-2.5 rounded-xl items-center ${activeTab === t.key ? 'bg-indigo-600' : 'bg-slate-800 border border-slate-700'}`}
                        activeOpacity={0.7}
                    >
                        <Feather name={t.icon as any} size={16} color={activeTab === t.key ? '#fff' : '#64748b'} />
                        <Text className={`text-xs font-black mt-1 ${activeTab === t.key ? 'text-white' : 'text-slate-500'}`}>
                            {t.label + ' (' + String(t.count) + ')'}
                        </Text>
                    </TouchableOpacity>
                ))}
            </View>
        );
    };

    // ─── Render: Book Card ───
    const renderBookCard = (book: Book) => {
        const progress = book.totalPages > 0 ? Math.round((book.currentPage / book.totalPages) * 100) : 0;
        const color = getBookColor(book.title);

        return (
            <TouchableOpacity
                key={book.id}
                activeOpacity={0.7}
                onPress={() => setDetailBook(book)}
                style={{ width: (Dimensions.get('window').width - 52) / 2 }}
                className="mb-3"
            >
                <View className="bg-slate-800 rounded-2xl overflow-hidden border border-slate-700">
                    {/* Book cover */}
                    {book.coverUrl ? (
                        <View className="h-36 items-center justify-center" style={{ backgroundColor: color + '10' }}>
                            <Image source={{ uri: book.coverUrl }} className="w-20 h-28 rounded-lg" resizeMode="cover" />
                            {book.favorite && (
                                <View className="absolute top-2 right-2">
                                    <Feather name="heart" size={14} color="#ef4444" />
                                </View>
                            )}
                            {book.status === 'done' && book.rating > 0 && (
                                <View className="absolute bottom-2 right-2 bg-black/40 rounded-lg px-1.5 py-0.5 flex-row items-center">
                                    <Feather name="star" size={9} color="#fbbf24" />
                                    <Text className="text-yellow-400 text-[9px] font-black ml-0.5">{String(book.rating)}</Text>
                                </View>
                            )}
                        </View>
                    ) : (
                        <View className="h-36 items-center justify-center" style={{ backgroundColor: color + '20' }}>
                            <View className="w-16 h-22 rounded-lg items-center justify-center" style={{ backgroundColor: color + '40' }}>
                                <Feather name="book" size={28} color={color} />
                            </View>
                            {book.favorite && (
                                <View className="absolute top-2 right-2">
                                    <Feather name="heart" size={14} color="#ef4444" />
                                </View>
                            )}
                            {book.status === 'done' && book.rating > 0 && (
                                <View className="absolute bottom-2 right-2 bg-black/40 rounded-lg px-1.5 py-0.5 flex-row items-center">
                                    <Feather name="star" size={9} color="#fbbf24" />
                                    <Text className="text-yellow-400 text-[9px] font-black ml-0.5">{String(book.rating)}</Text>
                                </View>
                            )}
                        </View>
                    )}

                    {/* Info */}
                    <View className="p-3">
                        <Text className="text-white font-black text-sm" numberOfLines={2}>{book.title}</Text>
                        <Text className="text-slate-500 text-[10px] font-bold mt-0.5" numberOfLines={1}>{book.author || 'Autor desconhecido'}</Text>

                        {book.genre ? (
                            <View className="mt-2">
                                <View className="bg-slate-700/60 self-start rounded-md px-1.5 py-0.5">
                                    <Text className="text-slate-400 text-[8px] font-bold">{book.genre}</Text>
                                </View>
                            </View>
                        ) : null}

                        {book.status === 'reading' && book.totalPages > 0 && (
                            <View className="mt-2">
                                <View className="flex-row justify-between mb-1">
                                    <Text className="text-slate-600 text-[9px] font-bold">
                                        {'p. ' + String(book.currentPage)}
                                    </Text>
                                    <Text className="text-slate-600 text-[9px] font-bold">{String(progress) + '%'}</Text>
                                </View>
                                <View className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
                                    <View className="h-full rounded-full bg-emerald-500" style={{ width: `${progress}%` }} />
                                </View>
                            </View>
                        )}

                        {book.status === 'done' && (
                            <View className="flex-row mt-2">
                                {[1, 2, 3, 4, 5].map(i => (
                                    <Feather key={i} name="star" size={10}
                                        color={i <= (book.rating || 0) ? '#fbbf24' : '#334155'} />
                                ))}
                            </View>
                        )}
                    </View>
                </View>
            </TouchableOpacity>
        );
    };

    // ─── Render: Empty State ───
    const renderEmpty = () => {
        const messages: Record<TabType, { icon: string; title: string; sub: string }> = {
            reading: { icon: 'book-open', title: 'Nenhum livro em leitura', sub: 'Comece a ler algo novo!' },
            want: { icon: 'bookmark', title: 'Lista de desejos vazia', sub: 'Adicione livros que deseja ler' },
            done: { icon: 'check-circle', title: 'Nenhum livro concluído', sub: 'Finalize seu primeiro livro!' },
        };
        const msg = messages[activeTab];
        return (
            <View className="items-center py-16">
                <View className="bg-slate-800 p-5 rounded-full mb-4 border border-slate-700">
                    <Feather name={msg.icon as any} size={40} color="#475569" />
                </View>
                <Text className="text-slate-500 font-bold text-base mb-1">{msg.title}</Text>
                <Text className="text-slate-600 text-sm text-center px-8">{msg.sub}</Text>
            </View>
        );
    };

    // ─── MAIN RETURN ───
    return (
        <View className="flex-1 bg-slate-900">
            {/* Header */}
            <View className="px-6 pt-16 pb-4">
                <View className="flex-row justify-between items-start">
                    <View>
                        <Text className="text-white text-3xl font-extrabold tracking-tight mb-1">Livros</Text>
                        <Text className="text-slate-400">Sua biblioteca pessoal</Text>
                    </View>
                    <View className="flex-row items-center" style={{ gap: 8 }}>
                        <TouchableOpacity
                            onPress={() => { setSearchVisible(!searchVisible); setSearchText(''); }}
                            className="p-2 bg-slate-800 rounded-full border border-slate-700"
                        >
                            <Feather name={searchVisible ? 'x' : 'search'} size={20} color="#94a3b8" />
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => openBookModal()} className="bg-indigo-500 rounded-2xl w-12 h-12 flex items-center justify-center" style={{ elevation: 4 }}>
                            <Feather name="plus" size={24} color="white" />
                        </TouchableOpacity>
                    </View>
                </View>

                {searchVisible && (
                    <View className="mt-3">
                        <TextInput
                            value={searchText}
                            onChangeText={setSearchText}
                            placeholder="Buscar por título ou autor..."
                            placeholderTextColor="#475569"
                            className="bg-slate-800 text-white rounded-xl px-4 py-3 text-base font-semibold border border-slate-700"
                            autoFocus
                        />
                    </View>
                )}
            </View>

            <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
                {renderStatsCard()}
                {renderTabs()}

                {/* Book grid */}
                <View className="flex-row flex-wrap mx-5 justify-between">
                    {filteredBooks.length === 0 ? (
                        <View className="w-full">{renderEmpty()}</View>
                    ) : (
                        filteredBooks.map(renderBookCard)
                    )}
                </View>

                <View className="h-28" />
            </ScrollView>



            {/* ═══ Book Detail Modal ═══ */}
            <Modal visible={!!detailBook} animationType="slide" transparent>
                <View className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0,0,0,0.7)' }}>
                    <View className="bg-slate-800 rounded-t-3xl pt-5 px-5 pb-10 border-t border-slate-700 max-h-[85%]">
                        <ScrollView showsVerticalScrollIndicator={false}>
                            {detailBook && (() => {
                                const b = books.find(bk => bk.id === detailBook.id) || detailBook;
                                const progress = b.totalPages > 0 ? Math.round((b.currentPage / b.totalPages) * 100) : 0;
                                const color = getBookColor(b.title);

                                return (
                                    <>
                                        {/* Header */}
                                        <View className="flex-row justify-between items-start mb-4">
                                            <View className="flex-1 mr-3">
                                                <Text className="text-white text-2xl font-black">{b.title}</Text>
                                                <Text className="text-slate-400 text-sm font-bold mt-1">{b.author || 'Autor desconhecido'}</Text>
                                            </View>
                                            <TouchableOpacity onPress={() => setDetailBook(null)} className="p-2 bg-slate-700 rounded-full">
                                                <Feather name="x" size={20} color="#94a3b8" />
                                            </TouchableOpacity>
                                        </View>

                                        {/* Cover */}
                                        {b.coverUrl ? (
                                            <View className="h-40 rounded-2xl items-center justify-center mb-4" style={{ backgroundColor: color + '10' }}>
                                                <Image source={{ uri: b.coverUrl }} className="w-24 h-36 rounded-xl" resizeMode="cover" />
                                            </View>
                                        ) : (
                                            <View className="h-32 rounded-2xl items-center justify-center mb-4" style={{ backgroundColor: color + '15' }}>
                                                <View className="w-20 h-28 rounded-lg items-center justify-center" style={{ backgroundColor: color + '30' }}>
                                                    <Feather name="book" size={32} color={color} />
                                                </View>
                                            </View>
                                        )}

                                        {/* Info tags */}
                                        <View className="flex-row flex-wrap mb-4" style={{ gap: 8 }}>
                                            {b.genre ? (
                                                <View className="bg-indigo-600/20 rounded-lg px-3 py-1.5">
                                                    <Text className="text-indigo-400 text-xs font-bold">{b.genre}</Text>
                                                </View>
                                            ) : null}
                                            {b.totalPages > 0 && (
                                                <View className="bg-slate-700/60 rounded-lg px-3 py-1.5">
                                                    <Text className="text-slate-400 text-xs font-bold">{String(b.totalPages) + ' páginas'}</Text>
                                                </View>
                                            )}
                                            <View className={`rounded-lg px-3 py-1.5 ${b.status === 'done' ? 'bg-emerald-900/30' : b.status === 'reading' ? 'bg-amber-900/30' : 'bg-slate-700/60'}`}>
                                                <Text className={`text-xs font-bold ${b.status === 'done' ? 'text-emerald-400' : b.status === 'reading' ? 'text-amber-400' : 'text-slate-400'}`}>
                                                    {b.status === 'done' ? 'Concluído' : b.status === 'reading' ? 'Lendo' : 'Quero Ler'}
                                                </Text>
                                            </View>
                                            <TouchableOpacity onPress={() => handleToggleFavorite(b)} className={`rounded-lg px-3 py-1.5 ${b.favorite ? 'bg-red-900/30' : 'bg-slate-700/60'}`}>
                                                <View className="flex-row items-center">
                                                    <Feather name="heart" size={12} color={b.favorite ? '#ef4444' : '#64748b'} />
                                                    <Text className={`text-xs font-bold ml-1 ${b.favorite ? 'text-red-400' : 'text-slate-400'}`}>
                                                        {b.favorite ? 'Favorito' : 'Favoritar'}
                                                    </Text>
                                                </View>
                                            </TouchableOpacity>
                                        </View>

                                        {/* Dates */}
                                        {(b.startDate || b.finishDate) && (
                                            <View className="bg-slate-700/40 rounded-xl p-3 mb-4" style={{ gap: 6 }}>
                                                {b.startDate ? (
                                                    <View className="flex-row items-center">
                                                        <Feather name="play" size={12} color="#6366f1" />
                                                        <Text className="text-slate-400 text-xs font-bold ml-2">{'Iniciado em ' + formatDate(b.startDate)}</Text>
                                                    </View>
                                                ) : null}
                                                {b.finishDate ? (
                                                    <View className="flex-row items-center">
                                                        <Feather name="check-circle" size={12} color="#10b981" />
                                                        <Text className="text-slate-400 text-xs font-bold ml-2">{'Finalizado em ' + formatDate(b.finishDate)}</Text>
                                                    </View>
                                                ) : null}
                                            </View>
                                        )}

                                        {/* Progress */}
                                        {b.status === 'reading' && b.totalPages > 0 && (
                                            <TouchableOpacity onPress={() => { setDetailBook(null); openProgressModal(b); }} activeOpacity={0.7}
                                                className="bg-slate-700/40 rounded-xl p-3 mb-4">
                                                <View className="flex-row justify-between mb-2">
                                                    <Text className="text-slate-400 text-xs font-bold">{'Progresso de Leitura'}</Text>
                                                    <Text className="text-slate-400 text-xs font-bold">
                                                        {String(b.currentPage) + ' / ' + String(b.totalPages) + ' (' + String(progress) + '%)'}
                                                    </Text>
                                                </View>
                                                <View className="h-2.5 bg-slate-700 rounded-full overflow-hidden">
                                                    <View className="h-full rounded-full bg-emerald-500" style={{ width: `${progress}%` }} />
                                                </View>
                                                <Text className="text-indigo-400 text-[10px] font-bold mt-2 text-center">{'Toque para atualizar →'}</Text>
                                            </TouchableOpacity>
                                        )}

                                        {/* Rating */}
                                        {b.status === 'done' && (
                                            <View className="bg-slate-700/40 rounded-xl p-3 mb-4">
                                                <Text className="text-slate-400 text-xs font-bold mb-2">{'Avaliação'}</Text>
                                                <View className="flex-row items-center mb-2">
                                                    {[1, 2, 3, 4, 5].map(i => (
                                                        <TouchableOpacity key={i} onPress={() => {
                                                            setRatingBook(b);
                                                            setRatingValue(i);
                                                            setReviewText(b.review || '');
                                                            setRatingModalVisible(true);
                                                        }}>
                                                            <Feather name="star" size={24} color={i <= (b.rating || 0) ? '#fbbf24' : '#334155'}
                                                                style={{ marginRight: 4 }} />
                                                        </TouchableOpacity>
                                                    ))}
                                                    {b.rating > 0 && (
                                                        <Text className="text-yellow-400 text-lg font-black ml-2">{String(b.rating) + '/5'}</Text>
                                                    )}
                                                </View>
                                                {b.review ? (
                                                    <View className="bg-slate-600/30 rounded-lg p-2 mt-1">
                                                        <Text className="text-slate-300 text-xs leading-relaxed">{b.review}</Text>
                                                    </View>
                                                ) : null}
                                            </View>
                                        )}

                                        {/* Action buttons */}
                                        <View style={{ gap: 8 }}>
                                            {b.status === 'want' && (
                                                <TouchableOpacity onPress={() => { setDetailBook(null); handleStartReading(b); }}
                                                    className="bg-indigo-600 rounded-xl py-3 items-center flex-row justify-center">
                                                    <Feather name="book-open" size={16} color="#fff" />
                                                    <Text className="text-white font-black text-sm ml-2">{'Começar a Ler'}</Text>
                                                </TouchableOpacity>
                                            )}
                                            {b.status === 'reading' && (
                                                <TouchableOpacity onPress={() => { setDetailBook(null); handleFinishBook(b); }}
                                                    className="bg-emerald-600 rounded-xl py-3 items-center flex-row justify-center">
                                                    <Feather name="check-circle" size={16} color="#fff" />
                                                    <Text className="text-white font-black text-sm ml-2">{'Finalizar Livro'}</Text>
                                                </TouchableOpacity>
                                            )}
                                            <View className="flex-row" style={{ gap: 8 }}>
                                                <TouchableOpacity onPress={() => { setDetailBook(null); openBookModal(b); }}
                                                    className="flex-1 bg-slate-700 rounded-xl py-3 items-center flex-row justify-center">
                                                    <Feather name="edit-2" size={14} color="#94a3b8" />
                                                    <Text className="text-slate-300 font-bold text-sm ml-2">{'Editar'}</Text>
                                                </TouchableOpacity>
                                                <TouchableOpacity onPress={() => handleDeleteBook(b)}
                                                    className="flex-1 bg-red-900/30 rounded-xl py-3 items-center flex-row justify-center border border-red-800/30">
                                                    <Feather name="trash-2" size={14} color="#ef4444" />
                                                    <Text className="text-red-400 font-bold text-sm ml-2">{'Excluir'}</Text>
                                                </TouchableOpacity>
                                            </View>
                                        </View>
                                    </>
                                );
                            })()}
                        </ScrollView>
                    </View>
                </View>
            </Modal>

            {/* ═══ Add/Edit Book Modal ═══ */}
            <Modal visible={bookModalVisible} animationType="slide" transparent>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0,0,0,0.7)' }}>
                    <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end' }}>
                        <View className="bg-slate-800 rounded-t-3xl pt-5 px-5 pb-10 border-t border-slate-700">

                            {/* ──── STEP 1: Search ──── */}
                            {addModalStep === 'search' && !editingBook ? (
                                <>
                                    <View className="flex-row justify-between items-center mb-5">
                                        <Text className="text-white text-xl font-black">{'Buscar Livro'}</Text>
                                        <TouchableOpacity onPress={() => setBookModalVisible(false)} className="p-2 bg-slate-700 rounded-full">
                                            <Feather name="x" size={20} color="#94a3b8" />
                                        </TouchableOpacity>
                                    </View>

                                    {/* Search input */}
                                    <View className="flex-row items-center bg-slate-700 rounded-xl border border-slate-600 px-4 mb-4">
                                        <Feather name="search" size={18} color="#64748b" />
                                        <TextInput
                                            value={apiSearchText}
                                            onChangeText={handleApiSearchChange}
                                            placeholder="Buscar por título, autor..."
                                            placeholderTextColor="#475569"
                                            className="flex-1 text-white py-3 ml-2 text-base font-semibold"
                                            autoFocus
                                        />
                                        {apiSearchText.length > 0 && (
                                            <TouchableOpacity onPress={() => { setApiSearchText(''); setApiResults([]); }}>
                                                <Feather name="x-circle" size={16} color="#64748b" />
                                            </TouchableOpacity>
                                        )}
                                    </View>

                                    {/* Results */}
                                    {apiLoading ? (
                                        <View className="items-center py-8">
                                            <ActivityIndicator size="large" color="#6366f1" />
                                            <Text className="text-slate-500 text-xs font-bold mt-2">{'Buscando livros...'}</Text>
                                        </View>
                                    ) : apiResults.length > 0 ? (
                                        <View style={{ gap: 8, maxHeight: 380 }}>
                                            <ScrollView showsVerticalScrollIndicator={false} nestedScrollEnabled>
                                                <View style={{ gap: 8 }}>
                                                    {apiResults.map(r => (
                                                        <TouchableOpacity
                                                            key={r.id}
                                                            activeOpacity={0.7}
                                                            onPress={() => selectApiBook(r)}
                                                            className="bg-slate-700/60 rounded-xl p-3 border border-slate-600/50 flex-row"
                                                        >
                                                            {r.thumbnail ? (
                                                                <Image
                                                                    source={{ uri: r.thumbnail }}
                                                                    className="w-12 h-16 rounded-lg mr-3"
                                                                    resizeMode="cover"
                                                                />
                                                            ) : (
                                                                <View className="w-12 h-16 rounded-lg mr-3 bg-slate-600 items-center justify-center">
                                                                    <Feather name="book" size={18} color="#475569" />
                                                                </View>
                                                            )}
                                                            <View className="flex-1">
                                                                <Text className="text-white font-black text-sm" numberOfLines={2}>{r.title}</Text>
                                                                <Text className="text-slate-400 text-[10px] font-bold mt-0.5" numberOfLines={1}>
                                                                    {r.authors.length > 0 ? r.authors.join(', ') : 'Autor desconhecido'}
                                                                </Text>
                                                                <View className="flex-row mt-1.5" style={{ gap: 4 }}>
                                                                    {r.pageCount > 0 && (
                                                                        <View className="bg-slate-600/60 rounded px-1.5 py-0.5">
                                                                            <Text className="text-slate-400 text-[8px] font-bold">{String(r.pageCount) + ' pág'}</Text>
                                                                        </View>
                                                                    )}
                                                                    {r.publishedDate && (
                                                                        <View className="bg-slate-600/60 rounded px-1.5 py-0.5">
                                                                            <Text className="text-slate-400 text-[8px] font-bold">{r.publishedDate.substring(0, 4)}</Text>
                                                                        </View>
                                                                    )}
                                                                    {r.categories.length > 0 && (
                                                                        <View className="bg-indigo-600/20 rounded px-1.5 py-0.5">
                                                                            <Text className="text-indigo-400 text-[8px] font-bold" numberOfLines={1}>{r.categories[0]}</Text>
                                                                        </View>
                                                                    )}
                                                                </View>
                                                            </View>
                                                            <Feather name="chevron-right" size={16} color="#475569" style={{ alignSelf: 'center' }} />
                                                        </TouchableOpacity>
                                                    ))}
                                                </View>
                                            </ScrollView>
                                        </View>
                                    ) : apiSearchText.length >= 2 && !apiLoading ? (
                                        <View className="items-center py-8">
                                            <Feather name="search" size={32} color="#334155" />
                                            <Text className="text-slate-600 text-sm font-bold mt-2">{'Nenhum resultado encontrado'}</Text>
                                        </View>
                                    ) : (
                                        <View className="items-center py-8">
                                            <Feather name="book" size={32} color="#334155" />
                                            <Text className="text-slate-600 text-sm font-bold mt-2">{'Digite para buscar livros'}</Text>
                                            <Text className="text-slate-700 text-xs mt-1">{'Google Books API'}</Text>
                                        </View>
                                    )}

                                    {/* Manual entry button */}
                                    <View className="mt-4 pt-4 border-t border-slate-700">
                                        <TouchableOpacity
                                            onPress={() => setAddModalStep('form')}
                                            className="flex-row items-center justify-center py-3 rounded-xl border border-dashed border-slate-600"
                                            activeOpacity={0.7}
                                        >
                                            <Feather name="edit-3" size={16} color="#6366f1" />
                                            <Text className="text-indigo-400 font-bold text-sm ml-2">{'Adicionar manualmente'}</Text>
                                        </TouchableOpacity>
                                    </View>
                                </>
                            ) : (
                                /* ──── STEP 2: Form ──── */
                                <>
                                    <View className="flex-row justify-between items-center mb-6">
                                        <View className="flex-row items-center">
                                            {!editingBook && (
                                                <TouchableOpacity onPress={() => setAddModalStep('search')} className="mr-2 p-1">
                                                    <Feather name="arrow-left" size={22} color="#94a3b8" />
                                                </TouchableOpacity>
                                            )}
                                            <Text className="text-white text-xl font-black">{editingBook ? 'Editar Livro' : 'Novo Livro'}</Text>
                                        </View>
                                        <TouchableOpacity onPress={() => setBookModalVisible(false)} className="p-2 bg-slate-700 rounded-full">
                                            <Feather name="x" size={20} color="#94a3b8" />
                                        </TouchableOpacity>
                                    </View>

                                    {/* Cover preview if from API */}
                                    {formCoverUrl ? (
                                        <View className="items-center mb-4">
                                            <Image
                                                source={{ uri: formCoverUrl }}
                                                className="w-20 h-28 rounded-xl"
                                                resizeMode="cover"
                                            />
                                        </View>
                                    ) : null}

                                    {/* Title */}
                                    <Text className="text-slate-400 text-xs font-bold uppercase mb-2">{'Título'}</Text>
                                    <TextInput
                                        value={formTitle} onChangeText={setFormTitle}
                                        placeholder="Ex: Hábitos Atômicos" placeholderTextColor="#475569"
                                        className="bg-slate-700 text-white rounded-xl px-4 py-3 text-base font-semibold border border-slate-600 mb-4"
                                    />

                                    {/* Author */}
                                    <Text className="text-slate-400 text-xs font-bold uppercase mb-2">{'Autor'}</Text>
                                    <TextInput
                                        value={formAuthor} onChangeText={setFormAuthor}
                                        placeholder="Ex: James Clear" placeholderTextColor="#475569"
                                        className="bg-slate-700 text-white rounded-xl px-4 py-3 text-base font-semibold border border-slate-600 mb-4"
                                    />

                                    {/* Genre */}
                                    <Text className="text-slate-400 text-xs font-bold uppercase mb-2">{'Gênero'}</Text>
                                    <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4">
                                        <View className="flex-row" style={{ gap: 6 }}>
                                            {GENRES.map(g => (
                                                <TouchableOpacity
                                                    key={g} onPress={() => setFormGenre(formGenre === g ? '' : g)}
                                                    className={`px-3 py-2 rounded-xl ${formGenre === g ? 'bg-indigo-600' : 'bg-slate-700 border border-slate-600'}`}
                                                >
                                                    <Text className={`text-xs font-bold ${formGenre === g ? 'text-white' : 'text-slate-400'}`}>{g}</Text>
                                                </TouchableOpacity>
                                            ))}
                                        </View>
                                    </ScrollView>

                                    {/* Pages */}
                                    <Text className="text-slate-400 text-xs font-bold uppercase mb-2">{'Total de Páginas'}</Text>
                                    <TextInput
                                        value={formTotalPages} onChangeText={setFormTotalPages}
                                        placeholder="Ex: 320" placeholderTextColor="#475569" keyboardType="numeric"
                                        className="bg-slate-700 text-white rounded-xl px-4 py-3 text-base font-semibold border border-slate-600 mb-4"
                                    />

                                    {/* Status */}
                                    <Text className="text-slate-400 text-xs font-bold uppercase mb-2">{'Status'}</Text>
                                    <View className="flex-row mb-5" style={{ gap: 8 }}>
                                        {([
                                            { key: 'want' as TabType, label: 'Quero Ler', icon: 'bookmark' },
                                            { key: 'reading' as TabType, label: 'Lendo', icon: 'book-open' },
                                            { key: 'done' as TabType, label: 'Lido', icon: 'check-circle' },
                                        ]).map(s => (
                                            <TouchableOpacity key={s.key} onPress={() => setFormStatus(s.key)}
                                                className={`flex-1 py-2.5 rounded-xl items-center ${formStatus === s.key ? 'bg-indigo-600' : 'bg-slate-700 border border-slate-600'}`}>
                                                <Feather name={s.icon as any} size={14} color={formStatus === s.key ? '#fff' : '#64748b'} />
                                                <Text className={`text-[10px] font-bold mt-1 ${formStatus === s.key ? 'text-white' : 'text-slate-500'}`}>{s.label}</Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>

                                    <TouchableOpacity onPress={handleSaveBook}
                                        className="bg-indigo-600 rounded-xl py-3.5 items-center" activeOpacity={0.8}>
                                        <Text className="text-white font-black text-base">{editingBook ? 'Salvar' : 'Adicionar Livro'}</Text>
                                    </TouchableOpacity>
                                </>
                            )}
                        </View>
                    </ScrollView>
                </KeyboardAvoidingView>
            </Modal>

            {/* ═══ Progress Modal ═══ */}
            <Modal visible={progressModalVisible} animationType="fade" transparent>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    className="flex-1 justify-center items-center" style={{ backgroundColor: 'rgba(0,0,0,0.7)' }}>
                    <View className="bg-slate-800 rounded-3xl p-5 mx-8 w-80 border border-slate-700">
                        <Text className="text-white text-lg font-black mb-1">{'Atualizar Página'}</Text>
                        {progressBook && (
                            <Text className="text-slate-500 text-xs font-bold mb-4">
                                {'Atual: página ' + String(progressBook.currentPage || 0) + ' de ' + String(progressBook.totalPages)}
                            </Text>
                        )}

                        <TextInput
                            value={progressInput} onChangeText={setProgressInput}
                            placeholder="Página atual" placeholderTextColor="#475569"
                            keyboardType="numeric" autoFocus
                            className="bg-slate-700 text-white rounded-xl px-4 py-3 text-base font-semibold border border-slate-600 mb-4"
                        />

                        {/* Quick buttons */}
                        {progressBook && (
                            <View className="flex-row mb-4" style={{ gap: 8 }}>
                                {[10, 25, 50].map(v => {
                                    const newPage = Math.min((progressBook.currentPage || 0) + v, progressBook.totalPages || 9999);
                                    return (
                                        <TouchableOpacity key={v} onPress={() => handleSaveProgress(newPage)}
                                            className="flex-1 bg-slate-700 rounded-xl py-2 items-center">
                                            <Text className="text-indigo-400 font-black text-sm">{'+' + String(v) + 'p'}</Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        )}

                        <View className="flex-row" style={{ gap: 10 }}>
                            <TouchableOpacity onPress={() => setProgressModalVisible(false)}
                                className="flex-1 bg-slate-700 rounded-xl py-3 items-center">
                                <Text className="text-slate-400 font-bold">{'Cancelar'}</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => handleSaveProgress(parseInt(progressInput) || 0)}
                                className="flex-1 bg-indigo-600 rounded-xl py-3 items-center">
                                <Text className="text-white font-black">{'Salvar'}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* ═══ Rating Modal ═══ */}
            <Modal visible={ratingModalVisible} animationType="fade" transparent>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    className="flex-1 justify-center items-center" style={{ backgroundColor: 'rgba(0,0,0,0.7)' }}>
                    <View className="bg-slate-800 rounded-3xl p-5 mx-8 w-80 border border-slate-700">
                        <Text className="text-white text-lg font-black mb-1">{'Avaliar Livro'}</Text>
                        {ratingBook && (
                            <Text className="text-slate-500 text-xs font-bold mb-4">{ratingBook.title}</Text>
                        )}

                        {/* Stars */}
                        <View className="flex-row justify-center mb-5" style={{ gap: 8 }}>
                            {[1, 2, 3, 4, 5].map(i => (
                                <TouchableOpacity key={i} onPress={() => setRatingValue(i)}>
                                    <Feather name="star" size={36} color={i <= ratingValue ? '#fbbf24' : '#334155'} />
                                </TouchableOpacity>
                            ))}
                        </View>

                        {/* Review */}
                        <Text className="text-slate-400 text-xs font-bold uppercase mb-2">{'Resenha (opcional)'}</Text>
                        <TextInput
                            value={reviewText} onChangeText={setReviewText}
                            placeholder="O que achou do livro?" placeholderTextColor="#475569"
                            multiline numberOfLines={3}
                            className="bg-slate-700 text-white rounded-xl px-4 py-3 text-sm font-semibold border border-slate-600 mb-4"
                            style={{ minHeight: 80, textAlignVertical: 'top' }}
                        />

                        <View className="flex-row" style={{ gap: 10 }}>
                            <TouchableOpacity onPress={() => setRatingModalVisible(false)}
                                className="flex-1 bg-slate-700 rounded-xl py-3 items-center">
                                <Text className="text-slate-400 font-bold">{'Cancelar'}</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={handleSaveRating}
                                className="flex-1 bg-indigo-600 rounded-xl py-3 items-center">
                                <Text className="text-white font-black">{'Salvar'}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>
        </View>
    );
}
