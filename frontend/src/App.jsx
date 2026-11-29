import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import {
    IdCard,
    ShieldCheck,
    Upload,
    FileSpreadsheet,
    FileText,
    Archive,
    Trash2,
    Download,
    CheckCircle2,
    AlertCircle,
    Lock,
    LogOut,
    Search,
    RefreshCw,
} from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

// ضغط الصورة بدقة 600x600 للحفاظ على الوضوح عند النسخ والحفظ من الإكسل والـ PDF
const resizeImageFile = (file, maxDim = 600) => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                let { width, height } = img;
                if (width > height && width > maxDim) {
                    height = Math.round((height * maxDim) / width);
                    width = maxDim;
                } else if (height > maxDim) {
                    width = Math.round((width * maxDim) / height);
                    height = maxDim;
                }
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);

                canvas.toBlob(
                    (blob) => {
                        const processedFile = new File([blob], 'photo.jpg', { type: 'image/jpeg' });
                        resolve({
                            file: processedFile,
                            previewUrl: canvas.toDataURL('image/jpeg', 0.92),
                        });
                    },
                    'image/jpeg',
                    0.92
                );
            };
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    });
};

// تحويل رابط الصورة السحابي إلى Base64 لدمجها فعلياً داخل ملفات Excel و PDF
const getRecordDateKey = (createdAt) => {
    if (!createdAt) return '';
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Cairo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(new Date(createdAt));
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
};

const formatRecordDate = (createdAt) => {
    if (!createdAt) return '-';
    return new Intl.DateTimeFormat('ar-EG', {
        timeZone: 'Africa/Cairo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
    }).format(new Date(createdAt));
};

const urlToBase64 = async (url) => {
    const res = await fetch(url);
    const blob = await res.blob();
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
};

export default function App() {
    const [activeTab, setActiveTab] = useState(() => {
        const hashTab = window.location.hash.replace('#', '');
        return hashTab === 'admin' ? 'admin' : 'register';
    });
    const [toast, setToast] = useState(null);
    const [deleteConfirmation, setDeleteConfirmation] = useState(null);

    // حالات صفحة التسجيل (الرقم القومي + الصورة فقط)
    const [nationalId, setNationalId] = useState('');
    const [photoFile, setPhotoFile] = useState(null);
    const [photoPreview, setPhotoPreview] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [formStatus, setFormStatus] = useState(null);
    const fileInputRef = useRef(null);

    // حالات لوحة الأدمن
    const [adminPassword, setAdminPassword] = useState('');
    const [isAdminAuth, setIsAdminAuth] = useState(false);
    const [records, setRecords] = useState([]);
    const [loadingRecords, setLoadingRecords] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [dateFilter, setDateFilter] = useState('');
    const [exporting, setExporting] = useState(false);

    const showToast = (type, text) => {
        setToast({ type, text });
    };

    const switchTab = (tab) => {
        setActiveTab(tab);
        window.history.pushState(null, '', `#${tab}`);
    };

    useEffect(() => {
        if (!window.location.hash) {
            window.history.replaceState(null, '', '#register');
        }

        const syncTabWithHash = () => {
            const tab = window.location.hash.replace('#', '');
            setActiveTab(tab === 'admin' ? 'admin' : 'register');
        };

        window.addEventListener('hashchange', syncTabWithHash);
        window.addEventListener('popstate', syncTabWithHash);
        return () => {
            window.removeEventListener('hashchange', syncTabWithHash);
            window.removeEventListener('popstate', syncTabWithHash);
        };
    }, []);

    useEffect(() => {
        if (!toast) return undefined;
        const timeout = window.setTimeout(() => setToast(null), 4000);
        return () => window.clearTimeout(timeout);
    }, [toast]);

    const handleFileChange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            setFormStatus({ type: 'error', text: 'يرجى اختيار ملف صورة صالح' });
            return;
        }
        const { file: processed, previewUrl } = await resizeImageFile(file);
        setPhotoFile(processed);
        setPhotoPreview(previewUrl);
        setFormStatus(null);
    };

    const handleRegisterSubmit = async (e) => {
        e.preventDefault();
        setFormStatus(null);

        if (!/^\d{14}$/.test(nationalId)) {
            setFormStatus({ type: 'error', text: 'الرقم القومي يجب أن يتكون من 14 رقماً' });
            return;
        }
        if (!photoFile) {
            setFormStatus({ type: 'error', text: 'يرجى إرفاق الصورة' });
            return;
        }

        try {
            setSubmitting(true);
            const formData = new FormData();
            formData.append('nationalId', nationalId);
            formData.append('photo', photoFile);

            const res = await axios.post(`${API_URL}/records`, formData);
            setFormStatus({ type: 'success', text: res.data.message });
            setNationalId('');
            setPhotoFile(null);
            setPhotoPreview('');
            if (fileInputRef.current) fileInputRef.current.value = '';
        } catch (err) {
            setFormStatus({
                type: 'error',
                text: err.response?.data?.message || 'تعذر إرسال البيانات إلى السيرفر',
            });
        } finally {
            setSubmitting(false);
        }
    };

    const fetchAdminRecords = async (pwd = adminPassword) => {
        try {
            setLoadingRecords(true);
            const res = await axios.get(`${API_URL}/admin/records`, {
                headers: { 'x-admin-password': pwd },
            });
            setRecords(res.data);
            setIsAdminAuth(true);
        } catch (err) {
            showToast('error', err.response?.data?.message || 'فشل الدخول أو جلب البيانات');
        } finally {
            setLoadingRecords(false);
        }
    };

    const handleAdminLogin = async (e) => {
        e.preventDefault();
        await fetchAdminRecords(adminPassword);
    };

    const handleDelete = (id) => {
        setDeleteConfirmation(id);
    };

    const confirmDelete = async () => {
        const id = deleteConfirmation;
        setDeleteConfirmation(null);
        try {
            await axios.delete(`${API_URL}/admin/records/${id}`, {
                headers: { 'x-admin-password': adminPassword },
            });
            setRecords((prev) => prev.filter((item) => item.id !== id));
            showToast('success', 'تم حذف السجل بنجاح');
        } catch (err) {
            showToast('error', 'فشل حذف السجل');
        }
    };

    // تصدير Excel بالصور الفعلية داخل الخلايا (قابلة للنسخ والحفظ)
    const exportToExcel = async () => {
        if (filteredRecords.length === 0) {
            showToast('error', 'لا توجد سجلات مطابقة للفترة المحددة للتصدير');
            return;
        }
        setExporting(true);
        try {
            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('الرقم القومي والصور', {
                views: [{ rightToLeft: true }],
            });

            worksheet.columns = [
                { header: 'م', key: 'index', width: 8 },
                { header: 'الرقم القومي', key: 'nationalId', width: 26 },
                { header: 'تاريخ ووقت الصورة', key: 'createdAt', width: 28 },
                { header: 'الصورة (كليك يمين للنسخ/الحفظ)', key: 'photo', width: 24 },
            ];

            const headerRow = worksheet.getRow(1);
            headerRow.height = 32;
            headerRow.eachCell((cell) => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 12 };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
            });

            for (let i = 0; i < filteredRecords.length; i++) {
                const item = filteredRecords[i];
                const rowIndex = i + 2;
                const row = worksheet.addRow({
                    index: i + 1,
                    nationalId: item.nationalId,
                    createdAt: formatRecordDate(item.createdAt),
                    photo: '',
                });

                row.height = 75;
                row.eachCell((cell) => {
                    cell.alignment = { vertical: 'middle', horizontal: 'center' };
                    cell.border = {
                        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
                        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
                        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
                        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
                    };
                });
                row.getCell('nationalId').numFmt = '@';

                try {
                    const base64Img = await urlToBase64(item.imageUrl);
                    const imageId = workbook.addImage({
                        base64: base64Img,
                        extension: 'jpeg',
                    });
                    worksheet.addImage(imageId, {
                        tl: { col: 3.2, row: rowIndex - 0.9 },
                        ext: { width: 82, height: 82 },
                        editAs: 'oneCell',
                    });
                } catch (imgErr) {
                    showToast('error', 'تعذر تضمين إحدى الصور في ملف Excel');
                }
            }

            const buffer = await workbook.xlsx.writeBuffer();
            saveAs(
                new Blob([buffer], {
                    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                }),
                `الرقم_القومي_والصور_${dateFilter || new Date().toLocaleDateString('sv-SE')}.xlsx`
            );
        } finally {
            setExporting(false);
        }
    };

    // تصدير PDF منسق مع صور فعلية قابلة للنسخ والتنزيل
    const exportToPDF = async () => {
        if (filteredRecords.length === 0) {
            showToast('error', 'لا توجد سجلات مطابقة للفترة المحددة للتصدير');
            return;
        }
        setExporting(true);
        try {
            const preparedRows = await Promise.all(
                filteredRecords.map(async (item, idx) => {
                    let imgSrc = item.imageUrl;
                    try {
                        imgSrc = await urlToBase64(item.imageUrl);
                    } catch {
                        // fallback to direct URL
                    }
                    return `
            <tr>
              <td>${idx + 1}</td>
              <td style="font-family:monospace;font-size:16px;font-weight:bold">${item.nationalId}</td>
              <td>${formatRecordDate(item.createdAt)}</td>
              <td>
                <a href="${imgSrc}" download="${item.nationalId}.jpg" title="اضغط لتنزيل الصورة أو كليك يمين للنسخ">
                  <img src="${imgSrc}" style="width:76px;height:76px;object-fit:cover;border-radius:8px;border:1px solid #cbd5e1" />
                </a>
              </td>
            </tr>
          `;
                })
            );

            const printWindow = window.open('', '_blank', 'width=900,height=800');
            printWindow.document.write(`
        <html lang="ar" dir="rtl">
        <head>
          <title>كشف الأرقام القومية والصور</title>
          <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&display=swap" rel="stylesheet">
          <style>
            body { font-family: 'Cairo', sans-serif; padding: 24px; color: #0f172a; }
            h1 { text-align: center; margin-bottom: 6px; }
            p { text-align: center; color: #64748b; margin-bottom: 20px; font-size: 13px; }
            table { width: 100%; border-collapse: collapse; }
            th { background: #0f172a; color: #fff; padding: 12px; border: 1px solid #0f172a; }
            td { padding: 10px; border: 1px solid #cbd5e1; text-align: center; vertical-align: middle; }
            tr:nth-child(even) { background: #f8fafc; }
            @media print { .no-print { display: none; } }
          </style>
        </head>
        <body>
          <div class="no-print" style="text-align:center;margin-bottom:15px;">
            <button onclick="window.print()" style="background:#2563eb;color:#fff;border:none;padding:10px 24px;border-radius:8px;font-family:Cairo;font-weight:bold;cursor:pointer;">
              حفظ كملف PDF / طباعة
            </button>
          </div>
          <h1>كشف الأرقام القومية والصور</h1>
          <p>تاريخ الاستخراج: ${new Date().toLocaleDateString('ar-EG')} | الفترة: ${dateFilter || 'كل التواريخ'} | الإجمالي: ${filteredRecords.length}</p>
          <table>
            <thead>
              <tr>
                <th style="width:60px">م</th>
                <th>الرقم القومي</th>
                <th>تاريخ ووقت الصورة</th>
                <th style="width:140px">الصورة</th>
              </tr>
            </thead>
            <tbody>${preparedRows.join('')}</tbody>
          </table>
        </body>
        </html>
      `);
            printWindow.document.close();
        } finally {
            setExporting(false);
        }
    };

    // تحميل جميع الصور في ملف ZIP مسماة بالرقم القومي فقط
    const downloadAllZip = async () => {
        try {
            setExporting(true);
            const res = await axios.get(`${API_URL}/admin/export-zip`, {
                headers: { 'x-admin-password': adminPassword },
                responseType: 'blob',
            });
            saveAs(res.data, `صور_الرقم_القومي_${new Date().toISOString().slice(0, 10)}.zip`);
        } catch (err) {
            showToast('error', 'تعذر تحميل ملف الصور المضغوط');
        } finally {
            setExporting(false);
        }
    };

    const filteredRecords = records.filter((r) => {
        const matchesSearch = r.nationalId.includes(searchQuery);
        const matchesDate = !dateFilter || getRecordDateKey(r.createdAt) === dateFilter;
        return matchesSearch && matchesDate;
    });

    return (
        <div className="min-h-screen flex flex-col">
            <header className="bg-slate-900 text-white shadow-md">
                <div className="max-w-5xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center">
                            <IdCard className="w-5 h-5 text-white" />
                        </div>
                        <div>
                            <h1 className="font-bold text-lg">بوابة الرقم القومي والصور</h1>
                            <p className="text-xs text-slate-400">رفع، عرض، تنزيل، وتصدير Excel و PDF</p>
                        </div>
                    </div>

                    <nav className="flex bg-slate-800 p-1 rounded-xl">
                        <button
                            onClick={() => switchTab('register')}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition ${activeTab === 'register' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                                }`}
                        >
                            <IdCard className="w-4 h-4" />
                            إدخال البيانات
                        </button>
                        <button
                            onClick={() => switchTab('admin')}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition ${activeTab === 'admin' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                                }`}
                        >
                            <ShieldCheck className="w-4 h-4" />
                            لوحة الأدمن
                        </button>
                    </nav>
                </div>
            </header>

            <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-8">
                {activeTab === 'register' ? (
                    <div className="max-w-md mx-auto bg-white rounded-2xl shadow-sm border border-slate-200 p-6 md:p-8">
                        <h2 className="text-2xl font-bold text-slate-800 mb-2">إدخال الرقم القومي والصورة</h2>
                        <p className="text-sm text-slate-500 mb-6">
                            أدخل الرقم القومي المكون من 14 رقماً وأرفق الصورة المطلوبة.
                        </p>

                        {formStatus && (
                            <div
                                className={`mb-5 p-4 rounded-xl flex items-center gap-3 text-sm font-semibold ${formStatus.type === 'success'
                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        : 'bg-red-50 text-red-700 border border-red-200'
                                    }`}
                            >
                                {formStatus.type === 'success' ? (
                                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                                ) : (
                                    <AlertCircle className="w-5 h-5 shrink-0" />
                                )}
                                <span>{formStatus.text}</span>
                            </div>
                        )}

                        <form onSubmit={handleRegisterSubmit} className="space-y-5">
                            <div>
                                <div className="flex justify-between items-center mb-1.5">
                                    <label className="text-sm font-bold text-slate-700">الرقم القومي (14 رقم)</label>
                                    <span className="text-xs font-mono text-slate-500">{nationalId.length} / 14</span>
                                </div>
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={14}
                                    value={nationalId}
                                    onChange={(e) => setNationalId(e.target.value.replace(/\D/g, ''))}
                                    placeholder="29901010101234"
                                    className="w-full px-4 py-3 rounded-xl border border-slate-300 font-mono text-lg tracking-wider focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none"
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-bold text-slate-700 mb-1.5">الصورة</label>
                                <div
                                    onClick={() => fileInputRef.current?.click()}
                                    className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-2xl p-6 text-center cursor-pointer transition bg-slate-50"
                                >
                                    {photoPreview ? (
                                        <div className="flex flex-col items-center">
                                            <img
                                                src={photoPreview}
                                                alt="معاينة"
                                                className="w-32 h-32 object-cover rounded-xl shadow mb-2 border border-slate-200"
                                            />
                                            <span className="text-xs text-blue-600 font-bold">اضغط لتغيير الصورة</span>
                                        </div>
                                    ) : (
                                        <div className="flex flex-col items-center text-slate-500">
                                            <Upload className="w-8 h-8 text-blue-600 mb-2" />
                                            <span className="text-sm font-bold text-slate-700">اضغط لرفع الصورة</span>
                                            <span className="text-xs mt-1">JPG, PNG, WEBP</span>
                                        </div>
                                    )}
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept="image/*"
                                        onChange={handleFileChange}
                                        className="hidden"
                                    />
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={submitting}
                                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-400 text-white font-bold py-3.5 rounded-xl shadow transition"
                            >
                                {submitting ? 'جاري الرفع والحفظ...' : 'إرسال وحفظ'}
                            </button>
                        </form>
                    </div>
                ) : !isAdminAuth ? (
                    <div className="max-w-md mx-auto bg-white rounded-2xl shadow-sm border border-slate-200 p-8 text-center">
                        <div className="w-14 h-14 bg-slate-900 text-white rounded-2xl flex items-center justify-center mx-auto mb-4">
                            <Lock className="w-7 h-7" />
                        </div>
                        <h2 className="text-xl font-bold mb-2">دخول لوحة تحكم الأدمن</h2>
                        <p className="text-sm text-slate-500 mb-6">أدخل كلمة مرور الأدمن لعرض وتصدير البيانات</p>
                        <form onSubmit={handleAdminLogin} className="space-y-4">
                            <input
                                type="password"
                                value={adminPassword}
                                onChange={(e) => setAdminPassword(e.target.value)}
                                placeholder="كلمة المرور"
                                className="w-full px-4 py-3 rounded-xl border border-slate-300 text-center focus:border-blue-500 outline-none"
                            />
                            <button
                                type="submit"
                                className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-3 rounded-xl"
                            >
                                دخول
                            </button>
                        </form>
                    </div>
                ) : (
                    <div className="space-y-6">
                        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 flex flex-wrap items-center justify-between gap-4">
                            <div>
                                <h2 className="text-xl font-bold text-slate-800">
                                    السجلات المسجلة ({filteredRecords.length})
                                </h2>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    يمكن عرض الصور وتنزيلها أو نسخها من Excel و PDF أو تحميل الكل بصيغة ZIP
                                </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5">
                                <button
                                    onClick={() => fetchAdminRecords()}
                                    className="p-2.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700"
                                    title="تحديث البيانات"
                                >
                                    <RefreshCw className={`w-4 h-4 ${loadingRecords ? 'animate-spin' : ''}`} />
                                </button>

                                <button
                                    onClick={exportToExcel}
                                    disabled={exporting || filteredRecords.length === 0}
                                    className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2.5 rounded-xl text-sm font-bold shadow-sm"
                                >
                                    <FileSpreadsheet className="w-4 h-4" />
                                    تصدير Excel بالصور
                                </button>

                                <button
                                    onClick={exportToPDF}
                                    disabled={exporting || filteredRecords.length === 0}
                                    className="flex items-center gap-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-4 py-2.5 rounded-xl text-sm font-bold shadow-sm"
                                >
                                    <FileText className="w-4 h-4" />
                                    تصدير PDF بالصور
                                </button>

                                <button
                                    onClick={downloadAllZip}
                                    disabled={exporting || records.length === 0}
                                    className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2.5 rounded-xl text-sm font-bold shadow-sm"
                                >
                                    <Archive className="w-4 h-4" />
                                    تحميل الصور (ZIP)
                                </button>

                                <button
                                    onClick={() => {
                                        setIsAdminAuth(false);
                                        setAdminPassword('');
                                    }}
                                    className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700"
                                    title="تسجيل خروج"
                                >
                                    <LogOut className="w-4 h-4" />
                                </button>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-end gap-3">
                            <div className="relative w-full max-w-md">
                                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-3.5" />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder="بحث بالرقم القومي..."
                                    className="w-full pr-10 pl-4 py-2.5 bg-white rounded-xl border border-slate-300 text-sm outline-none focus:border-blue-500"
                                />
                            </div>

                            <label className="flex flex-col gap-1 text-xs font-bold text-slate-600">
                                الفلترة حسب التاريخ
                                <input
                                    type="date"
                                    value={dateFilter}
                                    onChange={(e) => setDateFilter(e.target.value)}
                                    className="min-w-44 px-3 py-2.5 bg-white rounded-xl border border-slate-300 text-sm font-normal outline-none focus:border-blue-500"
                                />
                            </label>
                            <button
                                type="button"
                                onClick={() => {
                                    setDateFilter(getRecordDateKey(new Date().toISOString()));
                                }}
                                className="px-4 py-2.5 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 text-sm font-bold hover:bg-blue-100"
                            >
                                اليوم
                            </button>
                            {dateFilter && (
                                <button
                                    type="button"
                                    onClick={() => setDateFilter('')}
                                    className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-bold hover:bg-slate-50"
                                >
                                    إلغاء الفلتر
                                </button>
                            )}
                            <span className="text-sm text-slate-500 pb-2.5">
                                عدد النتائج: <strong className="text-slate-800">{filteredRecords.length}</strong>
                            </span>
                        </div>

                        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                            <div className="overflow-x-auto">
                                <table className="w-full text-right border-collapse">
                                    <thead>
                                        <tr className="bg-slate-900 text-white text-sm">
                                            <th className="py-3.5 px-4 w-14 text-center">#</th>
                                            <th className="py-3.5 px-4">الرقم القومي</th>
                                            <th className="py-3.5 px-4 text-center">تاريخ ووقت الصورة</th>
                                            <th className="py-3.5 px-4 text-center">الصورة</th>
                                            <th className="py-3.5 px-4 text-center w-28">إجراءات</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-200 text-sm">
                                        {filteredRecords.length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="py-10 text-center text-slate-400">
                                                    لا توجد بيانات مسجلة حالياً
                                                </td>
                                            </tr>
                                        ) : (
                                            filteredRecords.map((item, idx) => (
                                                <tr key={item.id} className="hover:bg-slate-50">
                                                    <td className="py-3 px-4 text-center font-bold text-slate-500">
                                                        {idx + 1}
                                                    </td>
                                                    <td className="py-3 px-4 font-mono text-base font-semibold text-slate-700">
                                                        {item.nationalId}
                                                    </td>
                                                    <td className="py-3 px-4 text-center text-slate-600 whitespace-nowrap">
                                                        {formatRecordDate(item.createdAt)}
                                                    </td>
                                                    <td className="py-3 px-4 text-center">
                                                        <a href={item.imageUrl} target="_blank" rel="noreferrer" title="عرض الصورة">
                                                            <img
                                                                src={item.imageUrl}
                                                                alt={item.nationalId}
                                                                className="w-16 h-16 object-cover rounded-xl mx-auto border border-slate-200 shadow-sm"
                                                            />
                                                        </a>
                                                    </td>
                                                    <td className="py-3 px-4 text-center">
                                                        <div className="flex items-center justify-center gap-2">
                                                            <a
                                                                href={item.imageUrl}
                                                                download={`${item.nationalId}.jpg`}
                                                                className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg"
                                                                title="تنزيل الصورة"
                                                            >
                                                                <Download className="w-4 h-4" />
                                                            </a>
                                                            <button
                                                                onClick={() => handleDelete(item.id)}
                                                                className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg"
                                                                title="حذف السجل"
                                                            >
                                                                <Trash2 className="w-4 h-4" />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                )}
            </main>

            {toast && (
                <div
                    className={`fixed top-5 left-1/2 -translate-x-1/2 z-50 min-w-[280px] max-w-[calc(100%-2rem)] px-5 py-4 rounded-xl shadow-lg border flex items-center gap-3 text-sm font-bold ${toast.type === 'success'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-red-50 text-red-700 border-red-200'
                        }`}
                    role="alert"
                >
                    {toast.type === 'success' ? (
                        <CheckCircle2 className="w-5 h-5 shrink-0" />
                    ) : (
                        <AlertCircle className="w-5 h-5 shrink-0" />
                    )}
                    <span>{toast.text}</span>
                </div>
            )}

            {deleteConfirmation !== null && (
                <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
                    <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl border border-slate-200 p-6">
                        <div className="w-12 h-12 bg-red-50 text-red-600 rounded-xl flex items-center justify-center mb-4">
                            <Trash2 className="w-6 h-6" />
                        </div>
                        <h2 className="text-lg font-bold text-slate-800 mb-2">تأكيد حذف السجل</h2>
                        <p className="text-sm text-slate-600 mb-6">هل أنت متأكد من حذف هذا السجل وصورته نهائياً؟ لا يمكن التراجع عن هذا الإجراء.</p>
                        <div className="flex gap-3">
                            <button
                                type="button"
                                onClick={() => setDeleteConfirmation(null)}
                                className="flex-1 px-4 py-3 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50"
                            >
                                إلغاء
                            </button>
                            <button
                                type="button"
                                onClick={confirmDelete}
                                className="flex-1 px-4 py-3 rounded-xl bg-red-600 text-white font-bold hover:bg-red-700"
                            >
                                حذف نهائي
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}