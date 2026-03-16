import React, { useState, useEffect, useMemo } from 'react';
import { 
  onAuthStateChanged, 
  User 
} from 'firebase/auth';
import { 
  collection, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  query, 
  orderBy, 
  serverTimestamp,
  increment
} from 'firebase/firestore';
import { 
  ref, 
  uploadBytes, 
  getDownloadURL 
} from 'firebase/storage';
import { 
  LayoutDashboard, 
  Package, 
  History, 
  Plus, 
  ArrowUpRight, 
  ArrowDownLeft, 
  Search, 
  Filter, 
  MoreVertical, 
  AlertTriangle,
  LogOut,
  User as UserIcon,
  Settings,
  Tag,
  Trash2,
  Edit2,
  FileText,
  RefreshCw,
  Menu,
  X,
  ChevronRight,
  ChevronLeft
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  Cell,
  PieChart,
  Pie
} from 'recharts';
import { format } from 'date-fns';
import { motion } from 'motion/react';
import imageCompression from 'browser-image-compression';

import { auth, db, storage, signInWithGoogle, logout } from './firebase';
import { Product, Category, Transaction, OperationType } from './types';
import { handleFirestoreError } from './utils/errorHandling';
import { Button, Input, Modal, cn } from './components/UI';
import { translations, Language } from './translations';

// --- Components ---

const StatCard = ({ title, value, icon: Icon, color, trend }: any) => (
  <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm hover:shadow-md transition-shadow">
    <div className="flex items-center justify-between mb-4">
      <div className={cn("p-3 rounded-xl", color)}>
        <Icon className="w-6 h-6 text-white" />
      </div>
      {trend && (
        <span className={cn("text-xs font-medium px-2 py-1 rounded-full", trend > 0 ? "bg-emerald-50 text-emerald-600" : "bg-red-50 text-red-600")}>
          {trend > 0 ? '+' : ''}{trend}%
        </span>
      )}
    </div>
    <h3 className="text-sm font-medium text-gray-500">{title}</h3>
    <p className="text-2xl font-bold text-gray-900 mt-1">{value}</p>
  </div>
);

// --- Main App ---

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [lang, setLang] = useState<Language>('km');
  const [activeTab, setActiveTab] = useState<'dashboard' | 'inventory' | 'history' | 'categories'>('dashboard');
  const [sortBy, setSortBy] = useState<'name' | 'brand' | 'code'>('name');

  const t = translations[lang];

  // Data State
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);

  // UI State
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [isTransactionModalOpen, setIsTransactionModalOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [saveAndAddAnother, setSaveAndAddAnother] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const itemsPerPage = 30;

  const closeModalWithCheck = (closeFn: () => void) => {
    if (isDirty) {
      if (window.confirm(t.discardChanges)) {
        closeFn();
        setIsDirty(false);
      }
    } else {
      closeFn();
    }
  };

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setUser(user);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // Handle unsaved changes on page leave
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const handleSignIn = async () => {
    if (signingIn) return;
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (error: any) {
      console.error("Sign in error:", error);
      if (error.code === 'auth/popup-blocked') {
        setAuthError(t.authPopupBlocked);
      } else if (error.code === 'auth/cancelled-popup-request') {
        // Ignore, another request is already pending
      } else if (error.code === 'auth/popup-closed-by-user') {
        // User closed the popup, no need to show error
      } else {
        setAuthError(t.authError);
      }
    } finally {
      setSigningIn(false);
    }
  };

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, categoryFilter, onlyLowStock, sortBy]);

  // Real-time Listeners
  useEffect(() => {
    if (!user) return;

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), orderBy('updatedAt', 'desc')),
      (snapshot) => {
        setProducts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Product)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'products')
    );

    const unsubCategories = onSnapshot(
      query(collection(db, 'categories'), orderBy('name')),
      (snapshot) => {
        setCategories(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Category)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'categories')
    );

    const unsubTransactions = onSnapshot(
      query(collection(db, 'transactions'), orderBy('date', 'desc')),
      (snapshot) => {
        setTransactions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Transaction)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'transactions')
    );

    return () => {
      unsubProducts();
      unsubCategories();
      unsubTransactions();
    };
  }, [user]);

  // --- Actions ---

  const handleAddProduct = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) return;
    setUploading(true);
    const formData = new FormData(e.currentTarget);
    const price = Number(formData.get('price'));
    const quantity = Number(formData.get('quantity'));
    const minStock = Number(formData.get('minStock'));

    if (price < 0 || quantity < 0 || minStock < 0) {
      alert(t.invalidValue);
      setUploading(false);
      return;
    }

    let pictureUrl = (formData.get('picture') as string) || '';

    // Handle file upload if a file is selected
    if (selectedFile) {
      try {
        // Image compression options
        const options = {
          maxSizeMB: 0.5, // Compress to under 500KB
          maxWidthOrHeight: 1280,
          useWebWorker: true
        };
        
        const compressedFile = await imageCompression(selectedFile, options);
        
        const storageRef = ref(storage, `products/${Date.now()}_${compressedFile.name}`);
        const snapshot = await uploadBytes(storageRef, compressedFile);
        pictureUrl = await getDownloadURL(snapshot.ref);
      } catch (error) {
        console.error("Error uploading image:", error);
        alert("Failed to upload image. Please try again.");
        setUploading(false);
        return;
      }
    }

    const data = {
      name: formData.get('name') as string,
      sku: (formData.get('sku') as string) || `SKU-${Math.random().toString(36).substring(2, 9).toUpperCase()}`,
      categoryId: formData.get('categoryId') as string,
      price,
      quantity,
      minStock,
      description: formData.get('description') as string,
      picture: pictureUrl,
      brand: formData.get('brand') as string,
      code: formData.get('code') as string,
      manufacturing: formData.get('manufacturing') as string,
      authorUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      if (selectedProduct) {
        await updateDoc(doc(db, 'products', selectedProduct.id), {
          ...data,
          updatedAt: serverTimestamp(),
        });
      } else {
        await addDoc(collection(db, 'products'), data);
      }
      
      setIsDirty(false);
      if (!saveAndAddAnother || selectedProduct) {
        setIsProductModalOpen(false);
        setSelectedProduct(null);
        setPreviewImage(null);
        setSelectedFile(null);
      } else {
        // Reset form for "Add Another"
        (e.target as HTMLFormElement).reset();
        setPreviewImage(null);
        setSelectedFile(null);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'products');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    if (!window.confirm(t.confirmDelete)) return;
    try {
      await deleteDoc(doc(db, 'products', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'products');
    }
  };

  const handleTransaction = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user || !selectedProduct) return;
    const formData = new FormData(e.currentTarget);
    const type = formData.get('type') as 'IN' | 'OUT';
    const quantity = Number(formData.get('quantity'));
    const dateStr = formData.get('date') as string;

    if (quantity <= 0) {
      alert(t.invalidValue);
      return;
    }

    try {
      // Record transaction
      await addDoc(collection(db, 'transactions'), {
        productId: selectedProduct.id,
        type,
        quantity,
        reason: formData.get('reason') as string,
        date: dateStr ? new Date(dateStr) : serverTimestamp(),
        authorUid: user.uid,
      });

      // Update product quantity
      await updateDoc(doc(db, 'products', selectedProduct.id), {
        quantity: increment(type === 'IN' ? quantity : -quantity),
        updatedAt: serverTimestamp(),
      });

      setIsDirty(false);
      setIsTransactionModalOpen(false);
      setSelectedProduct(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'transactions');
    }
  };

  const handleAddCategory = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) return;
    const formData = new FormData(e.currentTarget);
    const categoryData = {
      name: formData.get('name') as string,
      description: formData.get('description') as string,
      authorUid: user.uid,
    };

    try {
      if (selectedCategory) {
        await updateDoc(doc(db, 'categories', selectedCategory.id), categoryData);
      } else {
        await addDoc(collection(db, 'categories'), categoryData);
      }
      setIsDirty(false);
      setIsCategoryModalOpen(false);
      setSelectedCategory(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'categories');
    }
  };

  const handleDeleteCategory = async (id: string) => {
    if (!window.confirm(t.confirmDeleteCategory)) return;
    try {
      await deleteDoc(doc(db, 'categories', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'categories');
    }
  };

  const handleGenerateReport = () => {
    const reportWindow = window.open('', '_blank');
    if (!reportWindow) return;

    const reportDate = format(new Date(), 'dd MMM yyyy, HH:mm');
    
    const tableRows = products.map(p => {
      const category = categories.find(c => c.id === p.categoryId)?.name || t.uncategorized;
      return `
        <tr>
          <td>${p.name}</td>
          <td>${p.sku}</td>
          <td>${category}</td>
          <td>$${p.price.toLocaleString()}</td>
          <td>${p.quantity}</td>
          <td>$${(p.price * p.quantity).toLocaleString()}</td>
        </tr>
      `;
    }).join('');

    const categorySummary = categories.map(cat => {
      const catProducts = products.filter(p => p.categoryId === cat.id);
      const value = catProducts.reduce((acc, p) => acc + (p.price * p.quantity), 0);
      const stock = catProducts.reduce((acc, p) => acc + p.quantity, 0);
      if (stock === 0) return '';
      return `
        <div style="margin-bottom: 10px;">
          <strong>${cat.name}:</strong> ${stock} ${lang === 'km' ? 'គ្រឿង' : 'units'} - $${value.toLocaleString()}
        </div>
      `;
    }).join('');

    const html = `
      <html>
        <head>
          <title>${t.inventoryReport}</title>
          <style>
            @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap');
            body { font-family: 'Inter', sans-serif; padding: 40px; color: #1e293b; line-height: 1.5; }
            h1 { color: #059669; margin: 0; font-size: 24px; }
            .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 40px; border-bottom: 2px solid #f1f5f9; padding-bottom: 20px; }
            .summary { background: #f8fafc; padding: 24px; border-radius: 16px; margin-bottom: 40px; border: 1px solid #f1f5f9; }
            .summary h3 { margin-top: 0; color: #475569; font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 16px; }
            table { width: 100%; border-collapse: collapse; }
            th { text-align: left; background: #f8fafc; padding: 12px; font-size: 11px; text-transform: uppercase; color: #64748b; border-bottom: 2px solid #f1f5f9; }
            td { padding: 12px; border-bottom: 1px solid #f1f5f9; font-size: 13px; }
            .footer { margin-top: 60px; font-size: 11px; color: #94a3b8; text-align: center; border-top: 1px solid #f1f5f9; padding-top: 20px; }
            @media print {
              .no-print { display: none; }
              body { padding: 0; }
              .summary { border: 1px solid #e2e8f0; }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1>${t.inventoryReport}</h1>
              <p style="color: #64748b; margin: 4px 0 0 0;">${reportDate}</p>
            </div>
            <button class="no-print" onclick="window.print()" style="padding: 10px 24px; background: #059669; color: white; border: none; border-radius: 10px; cursor: pointer; font-weight: 600; font-family: inherit;">
              ${t.print}
            </button>
          </div>

          <div class="summary">
            <h3>${t.reportSummary}</h3>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 40px;">
              <div>
                <p style="margin: 8px 0;"><strong>${t.totalProducts}:</strong> ${stats.totalItems}</p>
                <p style="margin: 8px 0;"><strong>${t.totalStock}:</strong> ${stats.totalStock}</p>
                <p style="margin: 8px 0;"><strong>${t.stockValue}:</strong> $${stats.totalValue.toLocaleString()}</p>
              </div>
              <div>
                ${categorySummary}
              </div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th>${t.name}</th>
                <th>${t.sku}</th>
                <th>${t.category}</th>
                <th>${t.price}</th>
                <th>${t.quantity}</th>
                <th>${t.totalValue}</th>
              </tr>
            </thead>
            <tbody>
              ${tableRows}
            </tbody>
          </table>

          <div class="footer">
            <p>${t.appName} - ${reportDate}</p>
          </div>
        </body>
      </html>
    `;

    reportWindow.document.write(html);
    reportWindow.document.close();
  };

  // --- Computed Data ---

  const filteredProducts = useMemo(() => {
    const filtered = products.filter(p => {
      const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) || p.sku.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCategory = categoryFilter === 'all' || p.categoryId === categoryFilter;
      const matchesLowStock = !onlyLowStock || p.quantity <= (p.minStock || 0);
      return matchesSearch && matchesCategory && matchesLowStock;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'brand') return (a.brand || '').localeCompare(b.brand || '');
      if (sortBy === 'code') return (a.code || '').localeCompare(b.code || '');
      return 0;
    });
  }, [products, searchQuery, categoryFilter, onlyLowStock, sortBy]);

  const totalPages = Math.ceil(filteredProducts.length / itemsPerPage);
  const paginatedProducts = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredProducts.slice(start, start + itemsPerPage);
  }, [filteredProducts, currentPage]);

  const stats = useMemo(() => {
    const totalItems = products.length;
    const totalStock = products.reduce((acc, p) => acc + p.quantity, 0);
    const lowStock = products.filter(p => p.quantity <= (p.minStock || 0)).length;
    const totalValue = products.reduce((acc, p) => acc + (p.price * p.quantity), 0);
    
    const valueByCategory = categories.map(cat => {
      const catProducts = products.filter(p => p.categoryId === cat.id);
      const value = catProducts.reduce((acc, p) => acc + (p.price * p.quantity), 0);
      return { name: cat.name, value };
    }).filter(v => v.value > 0);

    return { totalItems, totalStock, lowStock, totalValue, valueByCategory };
  }, [products, categories]);

  const chartData = useMemo(() => {
    return categories.map(cat => ({
      name: cat.name,
      value: products.filter(p => p.categoryId === cat.id).reduce((acc, p) => acc + p.quantity, 0)
    })).filter(d => d.value > 0);
  }, [categories, products]);

  const recentTransactions = transactions.slice(0, 5).map(t => {
    const product = products.find(p => p.id === t.productId);
    return { ...t, productName: product?.name || 'Unknown' };
  });

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-emerald-600"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#f8fafc] p-4">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md bg-white p-8 rounded-3xl shadow-xl border border-gray-100 text-center"
        >
          <motion.h1 
            animate={{ 
              scale: [1, 1.05, 1],
              rotate: [0, 1, -1, 0]
            }}
            transition={{ 
              duration: 4,
              repeat: Infinity,
              ease: "easeInOut"
            }}
            className="text-5xl font-black mb-2 bg-gradient-to-r from-emerald-600 to-teal-500 bg-clip-text text-transparent tracking-tighter"
          >
            {t.appName}
          </motion.h1>
          <p className="text-gray-500 mb-8">{t.appDesc}</p>
          
          {authError && (
            <div className="mb-6 p-4 bg-red-50 border border-red-100 rounded-2xl text-red-600 text-sm flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 flex-shrink-0" />
              <p className="text-left">{authError}</p>
            </div>
          )}

          <Button 
            onClick={handleSignIn} 
            className="w-full py-4 text-lg" 
            size="lg"
            disabled={signingIn}
          >
            {signingIn ? (
              <div className="animate-spin rounded-full h-5 w-5 border-t-2 border-b-2 border-white mr-2"></div>
            ) : (
              <UserIcon className="w-5 h-5 mr-2" />
            )}
            {signingIn ? t.loggingIn : t.loginWithGoogle}
          </Button>

          <div className="mt-8 flex justify-center gap-4">
            <button 
              onClick={() => setLang('km')}
              className={cn("text-sm font-medium px-3 py-1 rounded-lg transition-all", lang === 'km' ? "bg-emerald-100 text-emerald-700" : "text-gray-400 hover:bg-gray-100")}
            >
              ភាសាខ្មែរ
            </button>
            <button 
              onClick={() => setLang('en')}
              className={cn("text-sm font-medium px-3 py-1 rounded-lg transition-all", lang === 'en' ? "bg-emerald-100 text-emerald-700" : "text-gray-400 hover:bg-gray-100")}
            >
              English
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <header className="lg:hidden h-16 bg-white border-b border-gray-100 flex items-center justify-between px-4 sticky top-0 z-40">
        <div className="flex items-center gap-2">
          <motion.span 
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            className="font-black text-xl bg-gradient-to-r from-emerald-600 to-teal-500 bg-clip-text text-transparent"
          >
            {t.appName}
          </motion.span>
        </div>
        <button 
          onClick={() => setIsMobileMenuOpen(true)}
          className="p-2 text-gray-500 hover:bg-gray-100 rounded-xl transition-all"
        >
          <Menu className="w-6 h-6" />
        </button>
      </header>

      {/* Mobile Drawer */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setIsMobileMenuOpen(false)} />
          <aside className="absolute right-0 top-0 bottom-0 w-80 bg-white shadow-2xl animate-in slide-in-from-right duration-300 flex flex-col">
            <div className="p-6 flex items-center justify-between border-b border-gray-100">
              <span className="font-bold text-xl text-gray-900">{t.settings || 'Settings'}</span>
              <button onClick={() => setIsMobileMenuOpen(false)} className="p-2 text-gray-400 hover:bg-gray-100 rounded-xl">
                <X className="w-6 h-6" />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-6 space-y-8">
              <div className="space-y-4">
                <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">{t.user}</h3>
                <div className="flex items-center gap-3 p-4 rounded-2xl bg-gray-50 border border-gray-100">
                  <img src={user.photoURL || ''} alt="" className="w-12 h-12 rounded-xl border-2 border-white shadow-sm" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-gray-900 truncate">{user.displayName}</p>
                    <p className="text-xs text-gray-500 truncate">{user.email}</p>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">{lang === 'km' ? 'ភាសា' : 'Language'}</h3>
                <div className="grid grid-cols-2 gap-3">
                  <button 
                    onClick={() => setLang('km')}
                    className={cn("py-3 rounded-xl font-bold text-sm transition-all border-2", lang === 'km' ? "border-emerald-500 bg-emerald-50 text-emerald-600" : "border-gray-100 text-gray-400")}
                  >
                    ភាសាខ្មែរ
                  </button>
                  <button 
                    onClick={() => setLang('en')}
                    className={cn("py-3 rounded-xl font-bold text-sm transition-all border-2", lang === 'en' ? "border-emerald-500 bg-emerald-50 text-emerald-600" : "border-gray-100 text-gray-400")}
                  >
                    English
                  </button>
                </div>
              </div>
            </div>

            <div className="p-6 border-t border-gray-100">
              <button
                onClick={logout}
                className="w-full flex items-center justify-center gap-3 px-4 py-4 rounded-2xl text-red-600 bg-red-50 font-bold hover:bg-red-100 transition-all"
              >
                <LogOut className="w-5 h-5" />
                {t.logout}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="w-64 bg-white border-r border-gray-100 hidden lg:flex flex-col sticky top-0 h-screen">
        <div className="p-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <motion.span 
              whileHover={{ scale: 1.05 }}
              className="font-black text-2xl bg-gradient-to-r from-emerald-600 to-teal-500 bg-clip-text text-transparent tracking-tighter cursor-default"
            >
              {t.appName}
            </motion.span>
          </div>
        </div>

        <nav className="flex-1 px-4 space-y-2 mt-4">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={cn(
              "w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all",
              activeTab === 'dashboard' ? "bg-emerald-50 text-emerald-600 font-medium" : "text-gray-500 hover:bg-gray-50"
            )}
          >
            <LayoutDashboard className="w-5 h-5" />
            {t.dashboard}
          </button>
          <button
            onClick={() => setActiveTab('inventory')}
            className={cn(
              "w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all",
              activeTab === 'inventory' ? "bg-emerald-50 text-emerald-600 font-medium" : "text-gray-500 hover:bg-gray-50"
            )}
          >
            <Package className="w-5 h-5" />
            {t.inventory}
          </button>
          <button
            onClick={() => setActiveTab('categories')}
            className={cn(
              "w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all",
              activeTab === 'categories' ? "bg-emerald-50 text-emerald-600 font-medium" : "text-gray-500 hover:bg-gray-50"
            )}
          >
            <Tag className="w-5 h-5" />
            {t.categories}
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={cn(
              "w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all",
              activeTab === 'history' ? "bg-emerald-50 text-emerald-600 font-medium" : "text-gray-500 hover:bg-gray-50"
            )}
          >
            <History className="w-5 h-5" />
            {t.history}
          </button>
        </nav>

        <div className="p-4 border-t border-gray-100 space-y-4">
          <div className="flex justify-center gap-2 p-1 bg-gray-50 rounded-xl">
            <button 
              onClick={() => setLang('km')}
              className={cn("flex-1 text-[10px] font-bold py-1.5 rounded-lg transition-all", lang === 'km' ? "bg-white shadow-sm text-emerald-600" : "text-gray-400")}
            >
              ខ្មែរ
            </button>
            <button 
              onClick={() => setLang('en')}
              className={cn("flex-1 text-[10px] font-bold py-1.5 rounded-lg transition-all", lang === 'en' ? "bg-white shadow-sm text-emerald-600" : "text-gray-400")}
            >
              EN
            </button>
          </div>
          
          <div className="flex items-center gap-3 p-3 rounded-2xl bg-gray-50">
            <img src={user.photoURL || ''} alt="" className="w-10 h-10 rounded-xl border-2 border-white shadow-sm" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-gray-900 truncate">{user.displayName}</p>
              <p className="text-xs text-gray-500 truncate">{user.email}</p>
            </div>
          </div>
          <button
            onClick={logout}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-red-600 hover:bg-red-50 transition-all"
          >
            <LogOut className="w-5 h-5" />
            {t.logout}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden pb-20 lg:pb-0">
        {/* Desktop Header */}
        <header className="h-20 bg-white border-b border-gray-100 hidden lg:flex items-center justify-between px-8 z-10">
          <h2 className="text-xl font-bold text-gray-900">
            {activeTab === 'dashboard' && t.dashboard}
            {activeTab === 'inventory' && t.inventory}
            {activeTab === 'categories' && t.categories}
            {activeTab === 'history' && t.history}
          </h2>

          <div className="flex items-center gap-4">
            {activeTab === 'inventory' && (
              <>
                <Button variant="secondary" onClick={handleGenerateReport}>
                  <FileText className="w-4 h-4 mr-2" />
                  {t.generateReport}
                </Button>
                <Button onClick={() => { setSelectedProduct(null); setIsProductModalOpen(true); setIsDirty(false); }}>
                  <Plus className="w-4 h-4 mr-2" />
                  {t.addProduct}
                </Button>
              </>
            )}
            {activeTab === 'categories' && (
              <Button onClick={() => { setSelectedCategory(null); setIsCategoryModalOpen(true); setIsDirty(false); }}>
                <Plus className="w-4 h-4 mr-2" />
                {t.addCategory}
              </Button>
            )}
          </div>
        </header>

        {/* Mobile Page Title & Actions */}
        <div className="lg:hidden p-4 flex items-center justify-between bg-white border-b border-gray-50">
          <h2 className="text-lg font-bold text-gray-900">
            {activeTab === 'dashboard' && t.dashboard}
            {activeTab === 'inventory' && t.inventory}
            {activeTab === 'categories' && t.categories}
            {activeTab === 'history' && t.history}
          </h2>
          <div className="flex gap-2">
            {activeTab === 'inventory' && (
              <button 
                onClick={() => { setSelectedProduct(null); setIsProductModalOpen(true); setIsDirty(false); }}
                className="p-2 bg-emerald-600 text-white rounded-xl shadow-lg shadow-emerald-200 active:scale-95 transition-all"
              >
                <Plus className="w-5 h-5" />
              </button>
            )}
            {activeTab === 'categories' && (
              <button 
                onClick={() => { setSelectedCategory(null); setIsCategoryModalOpen(true); setIsDirty(false); }}
                className="p-2 bg-emerald-600 text-white rounded-xl shadow-lg shadow-emerald-200 active:scale-95 transition-all"
              >
                <Plus className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Area */}
        <div className="flex-1 overflow-y-auto p-4 lg:p-8">
          {activeTab === 'dashboard' && (
            <div className="space-y-8 max-w-7xl mx-auto">
              {/* Stats Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                <StatCard 
                  title={t.totalProducts} 
                  value={stats.totalItems} 
                  icon={Package} 
                  color="bg-blue-600" 
                />
                <StatCard 
                  title={t.totalStock} 
                  value={stats.totalStock} 
                  icon={ArrowUpRight} 
                  color="bg-emerald-600" 
                />
                <StatCard 
                  title={t.lowStockAlert} 
                  value={stats.lowStock} 
                  icon={AlertTriangle} 
                  color="bg-amber-500" 
                />
                <StatCard 
                  title={t.stockValue} 
                  value={`$${stats.totalValue.toLocaleString()}`} 
                  icon={Settings} 
                  color="bg-indigo-600" 
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Chart */}
                <div className="lg:col-span-2 bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
                  <h3 className="text-lg font-bold text-gray-900 mb-6">{t.stockStatus}</h3>
                  <div className="h-[300px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: '#64748b', fontSize: 12}} />
                        <YAxis axisLine={false} tickLine={false} tick={{fill: '#64748b', fontSize: 12}} />
                        <Tooltip 
                          contentStyle={{borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)'}}
                          cursor={{fill: '#f8fafc'}}
                        />
                        <Bar dataKey="value" fill="#10b981" radius={[6, 6, 0, 0]} barSize={40} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Recent Activity */}
                <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
                  <h3 className="text-lg font-bold text-gray-900 mb-6">{t.recentTransactions}</h3>
                  <div className="space-y-4">
                    {recentTransactions.map((t_item) => (
                      <div key={t_item.id} className="flex items-center gap-4 p-3 rounded-2xl hover:bg-gray-50 transition-colors">
                        <div className={cn(
                          "p-2 rounded-xl",
                          t_item.type === 'IN' ? "bg-emerald-100 text-emerald-600" : "bg-red-100 text-red-600"
                        )}>
                          {t_item.type === 'IN' ? <ArrowDownLeft className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-gray-900 truncate">{t_item.productName}</p>
                          <p className="text-xs text-gray-500">{t_item.type === 'IN' ? t.stockIn : t.stockOut} • {t_item.quantity} {lang === 'km' ? 'គ្រឿង' : 'units'}</p>
                        </div>
                        <span className="text-[10px] font-medium text-gray-400">
                          {t_item.date?.seconds ? format(new Date(t_item.date.seconds * 1000), 'HH:mm') : '...'}
                        </span>
                      </div>
                    ))}
                    {recentTransactions.length === 0 && (
                      <p className="text-center text-gray-400 py-8 text-sm">{t.noResults}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'inventory' && (
            <div className="max-w-7xl mx-auto space-y-6">
              {/* Filters */}
              <div className="flex flex-col md:flex-row gap-4 items-center justify-between bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
                <div className="relative flex-1 w-full">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="text"
                    placeholder={t.searchPlaceholder}
                    className="w-full pl-10 pr-10 py-2 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500/20 transition-all text-sm"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  {searchQuery && (
                    <button 
                      onClick={() => setSearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3 w-full md:w-auto">
                  <select
                    className="flex-1 md:w-32 px-4 py-2 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500/20 text-sm"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as any)}
                  >
                    <option value="name">{t.sortByName}</option>
                    <option value="brand">{t.sortByBrand}</option>
                    <option value="code">{t.sortByCode}</option>
                  </select>

                  <select
                    className="flex-1 md:w-40 px-4 py-2 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500/20 text-sm"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                  >
                    <option value="all">{t.allCategories}</option>
                    {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  
                  <label className="flex items-center gap-2 px-4 py-2 bg-gray-50 rounded-xl cursor-pointer hover:bg-gray-100 transition-colors whitespace-nowrap">
                    <input 
                      type="checkbox" 
                      className="w-4 h-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                      checked={onlyLowStock}
                      onChange={(e) => setOnlyLowStock(e.target.checked)}
                    />
                    <span className="text-sm font-medium text-gray-700">{t.onlyLowStock}</span>
                  </label>

                  <Button variant="secondary" size="sm" onClick={() => { setSelectedCategory(null); setIsCategoryModalOpen(true); setIsDirty(false); }} className="h-9 px-3">
                    <Plus className="w-4 h-4 mr-1" />
                    {t.addCategory}
                  </Button>
                </div>
              </div>

              {/* Category Value Summary */}
              <div className="mb-8">
                <h3 className="text-sm font-bold text-gray-500 uppercase tracking-wider mb-4 px-1">{t.stockValueByCategory}</h3>
                <div className="flex gap-4 overflow-x-auto pb-2 scrollbar-hide">
                  {stats.valueByCategory.map((cv, idx) => (
                    <div key={idx} className="flex-shrink-0 bg-white p-4 rounded-2xl border border-gray-100 shadow-sm min-w-[160px]">
                      <p className="text-xs text-gray-500 font-medium mb-1 truncate">{cv.name}</p>
                      <p className="text-lg font-bold text-emerald-600">${cv.value.toLocaleString()}</p>
                    </div>
                  ))}
                  {stats.valueByCategory.length === 0 && (
                    <div className="w-full py-4 text-center bg-gray-50 rounded-2xl border border-dashed border-gray-200">
                      <p className="text-sm text-gray-400">{t.noResults}</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Table / Card View */}
              <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
                {/* Desktop Table View */}
                <div className="hidden md:block">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-50/50 border-b border-gray-100">
                        <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-wider">{t.productInfo}</th>
                        <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-wider">{t.category}</th>
                        <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-wider text-right">{t.price}</th>
                        <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-wider text-center">{t.quantity}</th>
                        <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-wider text-right">{t.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {paginatedProducts.map((p) => {
                        const category = categories.find(c => c.id === p.categoryId);
                        const isLowStock = p.quantity <= (p.minStock || 0);
                        return (
                          <tr key={p.id} className="hover:bg-gray-50/50 transition-colors group">
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-3">
                                {p.picture ? (
                                  <img src={p.picture} alt={p.name} className="w-10 h-10 rounded-lg object-cover border border-gray-100" referrerPolicy="no-referrer" />
                                ) : (
                                  <div className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center">
                                    <Package className="w-5 h-5 text-gray-400" />
                                  </div>
                                )}
                                <div className="flex flex-col">
                                  <span className="font-bold text-gray-900">{p.name}</span>
                                  <div className="flex items-center gap-2">
                                    <span className="text-[10px] text-gray-400 font-mono">{p.sku}</span>
                                    {p.brand && <span className="text-[10px] bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded uppercase font-bold">{p.brand}</span>}
                                    {p.code && <span className="text-[10px] text-emerald-600 font-bold">{p.code}</span>}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-6 py-4">
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
                                {category?.name || t.uncategorized}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-right font-medium text-gray-900">
                              ${p.price.toLocaleString()}
                            </td>
                            <td className="px-6 py-4">
                              <div className="flex flex-col items-center">
                                <span className={cn(
                                  "font-bold",
                                  isLowStock ? "text-red-600" : "text-gray-900"
                                )}>
                                  {p.quantity}
                                </span>
                                {isLowStock && (
                                  <span className="text-[10px] text-red-500 font-medium flex items-center gap-1">
                                    <AlertTriangle className="w-3 h-3" /> {t.lowStock}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-6 py-4 text-right">
                              <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button 
                                  onClick={() => { setSelectedProduct(p); setIsTransactionModalOpen(true); setIsDirty(false); }}
                                  className="p-2 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                                  title={t.stockInOut}
                                >
                                  <ArrowUpRight className="w-4 h-4" />
                                </button>
                                <button 
                                  onClick={() => { setSelectedProduct(p); setIsProductModalOpen(true); setIsDirty(false); }}
                                  className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                  title={t.editProduct}
                                >
                                  <Edit2 className="w-4 h-4" />
                                </button>
                                <button 
                                  onClick={() => handleDeleteProduct(p.id)}
                                  className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                  title={t.deleteProduct}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Card View */}
                <div className="md:hidden divide-y divide-gray-100">
                  {paginatedProducts.map((p) => {
                    const category = categories.find(c => c.id === p.categoryId);
                    const isLowStock = p.quantity <= (p.minStock || 0);
                    return (
                      <div key={p.id} className="p-4 space-y-4 active:bg-gray-50 transition-colors">
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-3">
                            {p.picture ? (
                              <img src={p.picture} alt={p.name} className="w-12 h-12 rounded-xl object-cover border border-gray-100" referrerPolicy="no-referrer" />
                            ) : (
                              <div className="w-12 h-12 rounded-xl bg-gray-100 flex items-center justify-center">
                                <Package className="w-6 h-6 text-gray-400" />
                              </div>
                            )}
                            <div>
                              <p className="font-bold text-gray-900">{p.name}</p>
                              <div className="flex items-center gap-2 mt-0.5">
                                <span className="text-[10px] text-gray-400 font-mono">{p.sku}</span>
                                <span className="text-[10px] bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded font-medium">
                                  {category?.name || t.uncategorized}
                                </span>
                              </div>
                              {isLowStock && (
                                <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-red-600 bg-red-50 px-1.5 py-0.5 rounded">
                                  <AlertTriangle className="w-2.5 h-2.5" /> {t.lowStock}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="font-bold text-gray-900">${p.price.toLocaleString()}</p>
                            <p className="text-xs text-gray-500">{t.quantity}: <span className={cn("font-bold", isLowStock ? "text-red-600" : "text-gray-900")}>{p.quantity}</span></p>
                          </div>
                        </div>
                        
                        <div className="flex gap-2">
                          <button 
                            onClick={() => { setSelectedProduct(p); setIsTransactionModalOpen(true); setIsDirty(false); }}
                            className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-emerald-50 text-emerald-600 rounded-xl text-xs font-bold active:scale-95 transition-all"
                          >
                            <ArrowUpRight className="w-4 h-4" />
                            {t.stockInOut}
                          </button>
                          <button 
                            onClick={() => { setSelectedProduct(p); setIsProductModalOpen(true); setIsDirty(false); }}
                            className="p-2.5 bg-gray-50 text-gray-600 rounded-xl active:scale-95 transition-all border border-gray-100"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button 
                            onClick={() => handleDeleteProduct(p.id)}
                            className="p-2.5 bg-red-50 text-red-600 rounded-xl active:scale-95 transition-all border border-red-100"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {filteredProducts.length === 0 && (
                  <div className="py-20 text-center">
                    <Search className="w-12 h-12 text-gray-200 mx-auto mb-4" />
                    <p className="text-gray-400">
                      {searchQuery ? `${t.noResults} "${searchQuery}"` : t.noProducts}
                    </p>
                    {searchQuery && (
                      <Button variant="ghost" size="sm" onClick={() => setSearchQuery('')} className="mt-2 text-emerald-600">
                        {t.clearSearch}
                      </Button>
                    )}
                  </div>
                )}

                {/* Pagination */}
                {filteredProducts.length > 0 && (
                  <div className="px-6 py-4 bg-gray-50/50 border-t border-gray-100 flex items-center justify-between">
                    <div className="text-sm text-gray-500">
                      {t.page} <span className="font-bold text-gray-900">{currentPage}</span> {t.of} <span className="font-bold text-gray-900">{totalPages}</span>
                    </div>
                    <div className="flex gap-2">
                      <Button 
                        variant="secondary" 
                        size="sm" 
                        onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                        disabled={currentPage === 1}
                      >
                        {t.previous}
                      </Button>
                      <Button 
                        variant="secondary" 
                        size="sm" 
                        onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                        disabled={currentPage === totalPages}
                      >
                        {t.next}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'categories' && (
            <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">
              {categories.map(cat => (
                <div key={cat.id} className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm hover:shadow-md transition-all group">
                  <div className="flex items-center justify-between mb-4">
                    <div className="p-3 bg-emerald-50 rounded-2xl">
                      <Tag className="w-6 h-6 text-emerald-600" />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-gray-400">
                        {products.filter(p => p.categoryId === cat.id).length} {lang === 'km' ? 'ទំនិញ' : 'products'}
                      </span>
                      <button 
                        onClick={() => { setSelectedCategory(cat); setIsCategoryModalOpen(true); setIsDirty(false); }}
                        className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-all"
                        title={t.editCategory}
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button 
                        onClick={() => handleDeleteCategory(cat.id)}
                        className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all"
                        title={t.deleteCategory || t.deleteProduct}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <h3 className="text-lg font-bold text-gray-900">{cat.name}</h3>
                  <p className="text-sm text-gray-500 mt-1">{cat.description || (lang === 'km' ? 'គ្មានការពិពណ៌នា' : 'No description')}</p>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'history' && (
            <div className="max-w-7xl mx-auto space-y-6">
              {/* Desktop View */}
              <div className="hidden md:block bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50/50 border-b border-gray-100">
                      <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-wider">{t.date}</th>
                      <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-wider">{t.productInfo}</th>
                      <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-wider">{t.type}</th>
                      <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-wider text-center">{t.quantity}</th>
                      <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase tracking-wider">{t.reason}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {transactions.map((t_item) => {
                      const product = products.find(p => p.id === t_item.productId);
                      return (
                        <tr key={t_item.id} className="hover:bg-gray-50/50 transition-colors">
                          <td className="px-6 py-4 text-sm text-gray-500">
                            {t_item.date?.seconds ? format(new Date(t_item.date.seconds * 1000), 'dd MMM yyyy, HH:mm') : '...'}
                          </td>
                          <td className="px-6 py-4 font-bold text-gray-900">{product?.name || 'Unknown'}</td>
                          <td className="px-6 py-4">
                            <span className={cn(
                              "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium",
                              t_item.type === 'IN' ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                            )}>
                              {t_item.type === 'IN' ? t.stockIn : t.stockOut}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-center font-bold text-gray-900">{t_item.quantity}</td>
                          <td className="px-6 py-4 text-sm text-gray-500">{t_item.reason || '-'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile View */}
              <div className="md:hidden space-y-4">
                {transactions.map((t_item) => {
                  const product = products.find(p => p.id === t_item.productId);
                  return (
                    <div key={t_item.id} className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
                      <div className="flex justify-between items-start mb-3">
                        <div>
                          <p className="font-bold text-gray-900">{product?.name || 'Unknown'}</p>
                          <p className="text-[10px] text-gray-400">
                            {t_item.date?.seconds ? format(new Date(t_item.date.seconds * 1000), 'dd MMM yyyy, HH:mm') : '...'}
                          </p>
                        </div>
                        <span className={cn(
                          "px-2 py-1 rounded-lg text-[10px] font-bold",
                          t_item.type === 'IN' ? "bg-emerald-50 text-emerald-600" : "bg-red-50 text-red-600"
                        )}>
                          {t_item.type === 'IN' ? t.stockIn : t.stockOut}
                        </span>
                      </div>
                      <div className="flex justify-between items-center pt-3 border-t border-gray-50">
                        <span className="text-xs text-gray-500">{t.reason}: <span className="text-gray-900">{t_item.reason || '-'}</span></span>
                        <span className="text-sm font-bold text-gray-900">{t_item.quantity} {lang === 'km' ? 'គ្រឿង' : 'units'}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Modals */}

      <Modal 
        isOpen={isProductModalOpen} 
        onClose={() => closeModalWithCheck(() => { setIsProductModalOpen(false); setSelectedProduct(null); setPreviewImage(null); setSelectedFile(null); })} 
        title={selectedProduct ? t.editProduct : t.addProduct}
      >
        <form onSubmit={handleAddProduct} onChange={() => setIsDirty(true)} className="space-y-4">
          <Input label={t.name} name="name" defaultValue={selectedProduct?.name} required />
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label={t.brand} name="brand" defaultValue={selectedProduct?.brand} />
            <Input label={t.code} name="code" defaultValue={selectedProduct?.code} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-gray-700 flex justify-between items-center">
                {t.sku}
                {!selectedProduct && (
                  <button 
                    type="button" 
                    onClick={() => {
                      const sku = `SKU-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
                      const input = document.querySelector('input[name="sku"]') as HTMLInputElement;
                      if (input) input.value = sku;
                    }}
                    className="text-[10px] font-bold text-emerald-600 hover:text-emerald-700 flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    {t.generateSku}
                  </button>
                )}
              </label>
              <Input name="sku" defaultValue={selectedProduct?.sku} required className="mt-0" />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-gray-700">{t.category}</label>
              <select name="categoryId" className="w-full px-4 py-2 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all" defaultValue={selectedProduct?.categoryId} required>
                <option value="">{lang === 'km' ? 'ជ្រើសរើសប្រភេទ' : 'Select Category'}</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Input label={`${t.price} ($)`} name="price" type="number" step="0.01" min="0" defaultValue={selectedProduct?.price} required />
            <Input label={t.quantity} name="quantity" type="number" min="0" defaultValue={selectedProduct?.quantity} disabled={!!selectedProduct} required />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label={t.minStock} name="minStock" type="number" min="0" defaultValue={selectedProduct?.minStock} />
            <Input label={t.manufacturing} name="manufacturing" defaultValue={selectedProduct?.manufacturing} />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-gray-700">{t.picture}</label>
            <div className="flex flex-col gap-3">
              <div className="flex gap-2">
                <Input 
                  name="picture" 
                  defaultValue={selectedProduct?.picture} 
                  placeholder="https://example.com/image.jpg" 
                  onChange={(e) => { setPreviewImage(e.target.value); setIsDirty(true); }}
                  className="flex-1"
                />
                <div className="relative">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setSelectedFile(file);
                        setIsDirty(true);
                        const reader = new FileReader();
                        reader.onloadend = () => {
                          setPreviewImage(reader.result as string);
                        };
                        reader.readAsDataURL(file);
                      }
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  />
                  <Button type="button" variant="secondary" className="h-full">
                    <Plus className="w-4 h-4" />
                  </Button>
                </div>
              </div>
              
              {(previewImage || selectedProduct?.picture) && (
                <div className="relative group">
                  <img 
                    src={previewImage || selectedProduct?.picture} 
                    alt="Preview" 
                    className="w-full h-32 object-cover rounded-xl border border-gray-100"
                    onError={() => setPreviewImage(null)}
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity rounded-xl flex items-center justify-center gap-2">
                    <span className="text-white text-xs font-bold">{t.preview}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewImage(null);
                        setSelectedFile(null);
                        if (selectedProduct) {
                          // We need to clear the picture in the form if it was pre-filled
                          const pictureInput = document.querySelector('input[name="picture"]') as HTMLInputElement;
                          if (pictureInput) pictureInput.value = '';
                        }
                        setIsDirty(true);
                      }}
                      className="p-1.5 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
                      title={t.removeImage}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <Input label={t.description} name="description" defaultValue={selectedProduct?.description} />

          {!selectedProduct && (
            <label className="flex items-center gap-3 p-3 rounded-xl bg-gray-50 border border-gray-100 cursor-pointer hover:bg-gray-100 transition-all">
              <input 
                type="checkbox" 
                checked={saveAndAddAnother} 
                onChange={(e) => { setSaveAndAddAnother(e.target.checked); setIsDirty(true); }}
                className="w-5 h-5 rounded-lg border-gray-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span className="text-sm font-medium text-gray-700">{t.saveAndAddAnother}</span>
            </label>
          )}

          <div className="pt-4 flex gap-3">
            <Button type="button" variant="secondary" className="flex-1" onClick={() => closeModalWithCheck(() => { setIsProductModalOpen(false); setSelectedProduct(null); setPreviewImage(null); setSelectedFile(null); })}>{t.cancel}</Button>
            <Button type="submit" className="flex-1" disabled={uploading}>
              {uploading ? t.uploading : (selectedProduct ? t.save : t.addProduct)}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal 
        isOpen={isTransactionModalOpen} 
        onClose={() => closeModalWithCheck(() => { setIsTransactionModalOpen(false); setSelectedProduct(null); })} 
        title={`${t.stockInOut}: ${selectedProduct?.name}`}
      >
        <form onSubmit={handleTransaction} onChange={() => setIsDirty(true)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-gray-700">{t.type}</label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex items-center justify-center p-3 rounded-xl border-2 cursor-pointer transition-all has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50">
                <input type="radio" name="type" value="IN" className="hidden" defaultChecked />
                <span className="text-sm font-bold text-gray-700">{t.stockIn}</span>
              </label>
              <label className="flex items-center justify-center p-3 rounded-xl border-2 cursor-pointer transition-all has-[:checked]:border-red-500 has-[:checked]:bg-red-50">
                <input type="radio" name="type" value="OUT" className="hidden" />
                <span className="text-sm font-bold text-gray-700">{t.stockOut}</span>
              </label>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label={t.quantity} name="quantity" type="number" min="1" required />
            <Input 
              label={t.date} 
              name="date" 
              type="datetime-local" 
              defaultValue={(() => {
                const now = new Date();
                now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
                return now.toISOString().slice(0, 16);
              })()} 
            />
          </div>
          <Input label={t.reason} name="reason" placeholder={lang === 'km' ? "ឧទាហរណ៍: លក់ចេញ, ទិញចូលថ្មី..." : "e.g., Sale, New Purchase..."} />
          <div className="pt-4 flex gap-3">
            <Button type="button" variant="secondary" className="flex-1" onClick={() => closeModalWithCheck(() => setIsTransactionModalOpen(false))}>{t.cancel}</Button>
            <Button type="submit" className="flex-1">{t.save}</Button>
          </div>
        </form>
      </Modal>

      <Modal 
        isOpen={isCategoryModalOpen} 
        onClose={() => closeModalWithCheck(() => { setIsCategoryModalOpen(false); setSelectedCategory(null); })} 
        title={selectedCategory ? t.editCategory : t.addCategory}
      >
        <form onSubmit={handleAddCategory} onChange={() => setIsDirty(true)} className="space-y-4">
          <Input label={t.categoryName} name="name" defaultValue={selectedCategory?.name} required />
          <Input label={t.description} name="description" defaultValue={selectedCategory?.description} />
          <div className="pt-4 flex gap-3">
            <Button type="button" variant="secondary" className="flex-1" onClick={() => closeModalWithCheck(() => { setIsCategoryModalOpen(false); setSelectedCategory(null); })}>{t.cancel}</Button>
            <Button type="submit" className="flex-1">{t.save}</Button>
          </div>
        </form>
      </Modal>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 px-2 py-2 flex items-center justify-around z-40 pb-safe">
        <button
          onClick={() => setActiveTab('dashboard')}
          className={cn(
            "flex flex-col items-center gap-1 p-2 rounded-xl transition-all min-w-[64px]",
            activeTab === 'dashboard' ? "text-emerald-600" : "text-gray-400"
          )}
        >
          <LayoutDashboard className={cn("w-6 h-6", activeTab === 'dashboard' && "fill-emerald-50")} />
          <span className="text-[10px] font-bold">{t.dashboard}</span>
        </button>
        <button
          onClick={() => setActiveTab('inventory')}
          className={cn(
            "flex flex-col items-center gap-1 p-2 rounded-xl transition-all min-w-[64px]",
            activeTab === 'inventory' ? "text-emerald-600" : "text-gray-400"
          )}
        >
          <Package className={cn("w-6 h-6", activeTab === 'inventory' && "fill-emerald-50")} />
          <span className="text-[10px] font-bold">{t.inventory}</span>
        </button>
        <button
          onClick={() => setActiveTab('categories')}
          className={cn(
            "flex flex-col items-center gap-1 p-2 rounded-xl transition-all min-w-[64px]",
            activeTab === 'categories' ? "text-emerald-600" : "text-gray-400"
          )}
        >
          <Tag className={cn("w-6 h-6", activeTab === 'categories' && "fill-emerald-50")} />
          <span className="text-[10px] font-bold">{t.categories}</span>
        </button>
        <button
          onClick={() => setActiveTab('history')}
          className={cn(
            "flex flex-col items-center gap-1 p-2 rounded-xl transition-all min-w-[64px]",
            activeTab === 'history' ? "text-emerald-600" : "text-gray-400"
          )}
        >
          <History className={cn("w-6 h-6", activeTab === 'history' && "fill-emerald-50")} />
          <span className="text-[10px] font-bold">{t.history}</span>
        </button>
      </nav>
    </div>
  );
}
