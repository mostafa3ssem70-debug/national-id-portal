const express = require('express');
const cors = require('cors');
const multer = require('multer');
const mongoose = require('mongoose');
const { v2: cloudinary } = require('cloudinary');
const archiver = require('archiver');
const axios = require('axios');
require('dotenv').config();

const Record = require('./models/Record');

const app = express();
const PORT = process.env.PORT || 5000;

const rawPasswords =
    process.env.ADMIN_PASSWORDS || process.env.ADMIN_PASSWORD || '1234';
const ADMIN_PASSWORDS = rawPasswords
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

const isValidAdminPassword = (password) =>
    typeof password === 'string' && ADMIN_PASSWORDS.includes(password.trim());

app.use(cors());
app.use(express.json({ limit: '20mb' }));

// إعداد التخزين السحابي للصور (Cloudinary)
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
});

// الاتصال بقاعدة البيانات السحابية (MongoDB Atlas)
mongoose
    .connect(process.env.MONGODB_URI)
    .then(() => console.log('MongoDB Atlas connected successfully'))
    .catch((err) => {
        console.error('MongoDB Atlas connection error:', err.message);
        process.exit(1);
    });

// رفع الصورة في الذاكرة لإرسالها مباشرة إلى Cloudinary
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith('image/')) {
            cb(null, true);
        } else {
            cb(new Error('يُسمح برفع ملفات الصور فقط'));
        }
    },
});

const verifyAdmin = (req, res, next) => {
    const token = req.headers['x-admin-password'];
    if (!isValidAdminPassword(token)) {
        return res.status(401).json({ message: 'كلمة مرور الأدمن غير صحيحة' });
    }
    next();
};

const uploadToCloudinary = (buffer, publicId) => {
    return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream({
                folder: 'national_id_photos',
                public_id: publicId,
                overwrite: true,
                resource_type: 'image',
            },
            (error, result) => {
                if (error) reject(error);
                else resolve(result);
            }
        );
        stream.end(buffer);
    });
};

app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
});

// تسجيل الرقم القومي والصورة فقط
app.post('/api/records', upload.single('photo'), async(req, res) => {
    try {
        const { nationalId } = req.body;

        if (!nationalId || !req.file) {
            return res.status(400).json({ message: 'الرقم القومي والصورة مطلوبة' });
        }

        if (!/^\d{14}$/.test(nationalId)) {
            return res.status(400).json({ message: 'الرقم القومي يجب أن يتكون من 14 رقماً' });
        }

        const existing = await Record.findOne({ nationalId });
        if (existing) {
            return res.status(409).json({ message: 'هذا الرقم القومي مسجل بالفعل' });
        }

        const uploaded = await uploadToCloudinary(
            req.file.buffer,
            `${nationalId}_${Date.now()}`
        );

        const created = await Record.create({
            nationalId,
            imageUrl: uploaded.secure_url,
            imagePublicId: uploaded.public_id,
        });

        res.status(201).json({
            message: 'تم حفظ الرقم القومي ورفع الصورة بنجاح',
            id: created._id,
        });
    } catch (error) {
        console.error('Error creating record:', error);
        res.status(500).json({ message: 'حدث خطأ أثناء حفظ البيانات' });
    }
});

// دخول الأدمن
app.post('/api/admin/login', (req, res) => {
    const { password } = req.body;
    if (isValidAdminPassword(password)) {
        return res.json({ success: true });
    }
    res.status(401).json({ message: 'كلمة مرور الأدمن غير صحيحة' });
});

// جلب كل السجلات للأدمن
app.get('/api/admin/records', verifyAdmin, async(req, res) => {
    try {
        const records = await Record.find().sort({ createdAt: -1 }).lean();
        res.json(
            records.map((r) => ({
                id: r._id,
                nationalId: r.nationalId,
                imageUrl: r.imageUrl,
                createdAt: r.createdAt,
            }))
        );
    } catch (error) {
        res.status(500).json({ message: 'فشل في جلب السجلات' });
    }
});

// تحميل جميع الصور في ملف ZIP مسماة بالرقم القومي فقط
app.get('/api/admin/export-zip', verifyAdmin, async(req, res) => {
    try {
        const records = await Record.find().sort({ createdAt: -1 }).lean();
        res.attachment(`NationalID_Photos_${new Date().toISOString().slice(0, 10)}.zip`);

        const archive = archiver('zip', { zlib: { level: 9 } });
        archive.pipe(res);

        for (const item of records) {
            try {
                const response = await axios.get(item.imageUrl, { responseType: 'arraybuffer' });
                archive.append(Buffer.from(response.data), {
                    name: `${item.nationalId}.jpg`,
                });
            } catch (err) {
                console.error('Failed fetching image for ZIP:', item.imageUrl);
            }
        }

        await archive.finalize();
    } catch (error) {
        res.status(500).json({ message: 'فشل إنشاء ملف ZIP' });
    }
});

// حذف سجل من قاعدة البيانات وصورته من Cloudinary
app.delete('/api/admin/records/:id', verifyAdmin, async(req, res) => {
    try {
        const record = await Record.findById(req.params.id);
        if (!record) {
            return res.status(404).json({ message: 'السجل غير موجود' });
        }

        if (record.imagePublicId) {
            await cloudinary.uploader.destroy(record.imagePublicId);
        }

        await Record.findByIdAndDelete(req.params.id);
        res.json({ message: 'تم حذف السجل والصورة بنجاح' });
    } catch (error) {
        res.status(500).json({ message: 'حدث خطأ أثناء الحذف' });
    }
});

if (!process.env.VERCEL) {
    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
}

module.exports = app;