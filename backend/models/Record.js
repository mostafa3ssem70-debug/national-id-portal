const mongoose = require('mongoose');

const recordSchema = new mongoose.Schema({
    nationalId: {
        type: String,
        required: [true, 'الرقم القومي مطلوب'],
        unique: true,
        match: [/^\d{14}$/, 'الرقم القومي يجب أن يتكون من 14 رقماً'],
    },
    imageUrl: {
        type: String,
        required: [true, 'رابط الصورة مطلوب'],
    },
    imagePublicId: {
        type: String,
        required: [true, 'معرّف الصورة مطلوب'],
    },
}, { timestamps: true });

module.exports = mongoose.model('Record', recordSchema);