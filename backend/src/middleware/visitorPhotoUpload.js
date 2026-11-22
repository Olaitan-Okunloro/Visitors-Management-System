import multer from 'multer';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
const uploadDir = path.resolve(process.cwd(), 'storage', 'visitor-photos');
fs.mkdirSync(uploadDir, { recursive: true });
const allowed = new Map([['image/jpeg','.jpg'],['image/png','.png'],['image/webp','.webp']]);
const storage = multer.diskStorage({ destination: (_req,_file,cb)=>cb(null,uploadDir), filename: (_req,file,cb)=>cb(null,`${randomUUID()}${allowed.get(file.mimetype)||'.bin'}`) });
export const visitorPhotoUpload = multer({ storage, limits:{fileSize:2*1024*1024,files:1}, fileFilter:(_req,file,cb)=>allowed.has(file.mimetype)?cb(null,true):cb(new Error('Only JPG, PNG and WEBP photographs are accepted.')) });
