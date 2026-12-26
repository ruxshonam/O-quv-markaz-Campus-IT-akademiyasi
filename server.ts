import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import path from 'path';
import { dbManager } from './server/db.ts';

dotenv.config();

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

app.use(express.json({ limit: '15mb' }));

// Shared server-side GoogleGenAI client
const apiKey = process.env.GEMINI_API_KEY || '';
const ai = new GoogleGenAI({
  apiKey: apiKey,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Middleware for token authentication
const authenticateUser = (req: any, res: any, next: any) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }
  const token = authHeader.split(' ')[1];
  const decoded = dbManager.verifyToken(token);
  if (decoded) {
    req.user = decoded;
  }
  next();
};

app.use(authenticateUser);

// Require admin middleware
const requireAdmin = (req: any, res: any, next: any) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Ruxsat berilmadi: Faqat administratorlar uchun' });
  }
  next();
};

// ==========================================
// 1. AUTHENTICATION ENDPOINTS
// ==========================================
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Elektron pochta va parol kiritilishi shart' });
  }

  const userWithHash = dbManager.findUserByEmail(email);
  if (!userWithHash) {
    return res.status(401).json({ error: "Foydalanuvchi topilmadi yoki parol noto'g'ri" });
  }

  const valid = dbManager.verifyPassword(password, userWithHash.passwordHash);
  if (!valid) {
    return res.status(401).json({ error: "Elektron pochta yoki parol noto'g'ri" });
  }

  const { passwordHash: _, ...safeUser } = userWithHash;
  const token = dbManager.generateToken(safeUser);

  res.json({
    token,
    user: safeUser,
  });
});

app.post('/api/auth/register', (req, res) => {
  const { email, name, password, role } = req.body;
  if (!email || !name || !password) {
    return res.status(400).json({ error: 'Barcha maydonlarni to\'ldiring' });
  }

  try {
    const newUser = dbManager.createUser({ email, name, password, role: role || 'student' });
    const token = dbManager.generateToken(newUser);
    res.json({ token, user: newUser });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/auth/me', (req: any, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Tizimga kirmagan' });
  }
  const user = dbManager.findUserById(req.user.id);
  res.json({ user });
});

// ==========================================
// 2. STUDENTS CRUD ENDPOINTS
// ==========================================
app.get('/api/students', (req, res) => {
  const { search, course, level } = req.query;
  const students = dbManager.getStudents({
    search: search as string,
    course: course as string,
    level: level as string,
  });
  res.json(students);
});

app.get('/api/students/:id', (req, res) => {
  const student = dbManager.getStudentById(req.params.id);
  if (!student) return res.status(404).json({ error: 'Talaba topilmadi' });
  res.json(student);
});

app.post('/api/students', (req, res) => {
  const { firstName, lastName, phone, age, grade, selectedCourse, level, photo, address, notes, parentName, parentPhone } = req.body;
  if (!firstName || !lastName || !phone) {
    return res.status(400).json({ error: 'Ism, familiya va telefon raqami majburiy' });
  }

  const newStudent = dbManager.createStudent({
    firstName,
    lastName,
    phone,
    age: parseInt(age) || 16,
    grade: grade || '10-sinf',
    selectedCourse: selectedCourse || 'Python & Veb Dasturlash (HTML, CSS, JS)',
    courseId: req.body.courseId || 'crs-python',
    level: level || 'EASY',
    photo: photo || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80',
    address: address || "Oltinko'l tumani",
    notes: notes || '',
    parentName: typeof parentName === 'string' ? parentName.trim() : '',
    parentPhone: typeof parentPhone === 'string' ? parentPhone.trim() : '',
  });

  res.status(201).json(newStudent);
});

app.put('/api/students/:id', (req, res) => {
  try {
    const updated = dbManager.updateStudent(req.params.id, req.body);
    res.json(updated);
  } catch (e: any) {
    res.status(404).json({ error: e.message });
  }
});

app.delete('/api/students/:id', (req, res) => {
  try {
    const result = dbManager.deleteStudent(req.params.id);
    res.json(result);
  } catch (e: any) {
    res.status(404).json({ error: e.message });
  }
});

// ==========================================
// 3. TEACHERS CRUD ENDPOINTS
// ==========================================
app.get('/api/teachers', (req, res) => {
  res.json(dbManager.getTeachers());
});

app.post('/api/teachers', (req, res) => {
  const { firstName, lastName, phone, subject, experienceYears, bio, photo, email } = req.body;
  if (!firstName || !lastName || !phone || !subject) {
    return res.status(400).json({ error: 'Barcha asosiy ma\'lumotlar kiritilishi shart' });
  }

  const teacher = dbManager.createTeacher({
    firstName,
    lastName,
    phone,
    subject,
    experienceYears: parseInt(experienceYears) || 3,
    experienceText: `${experienceYears || 3} yillik sohaviy tajriba`,
    bio: bio || '',
    photo: typeof photo === 'string' ? photo : '',
    assignedCourses: req.body.assignedCourses || [],
    email: email || '',
  });

  res.status(201).json(teacher);
});

app.put('/api/teachers/:id', (req, res) => {
  try {
    const updated = dbManager.updateTeacher(req.params.id, req.body);
    res.json(updated);
  } catch (e: any) {
    res.status(404).json({ error: e.message });
  }
});

app.delete('/api/teachers/:id', (req, res) => {
  try {
    const result = dbManager.deleteTeacher(req.params.id);
    res.json(result);
  } catch (e: any) {
    res.status(404).json({ error: e.message });
  }
});

// ==========================================
// 4. COURSES & LESSONS ENDPOINTS
// ==========================================
app.get('/api/courses', (req, res) => {
  res.json(dbManager.getCourses());
});

app.get('/api/courses/:id', (req, res) => {
  const course = dbManager.getCourseById(req.params.id);
  if (!course) return res.status(404).json({ error: 'Kurs topilmadi' });
  res.json(course);
});

app.get('/api/lessons', (req, res) => {
  const { courseId } = req.query;
  res.json(dbManager.getLessons(courseId as string));
});

app.post('/api/lessons', (req, res) => {
  try {
    const lesson = dbManager.createLesson(req.body);
    res.status(201).json(lesson);
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

app.put('/api/lessons/:id', (req, res) => {
  try {
    const updated = dbManager.updateLesson(req.params.id, req.body);
    res.json(updated);
  } catch (e: any) {
    res.status(404).json({ error: e.message });
  }
});

app.delete('/api/lessons/:id', (req, res) => {
  try {
    const result = dbManager.deleteLesson(req.params.id);
    res.json(result);
  } catch (e: any) {
    res.status(404).json({ error: e.message });
  }
});

app.post('/api/lessons/:id/toggle-progress', (req, res) => {
  const { studentId } = req.body;
  if (!studentId) return res.status(400).json({ error: 'Talaba ID talab qilinadi' });

  try {
    const result = dbManager.toggleLessonProgress(studentId, req.params.id);
    res.json(result);
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

// ==========================================
// 5. EXAMS & TESTS ENDPOINTS
// ==========================================
app.get('/api/exams/topics', (req, res) => {
  const { courseId } = req.query;
  res.json(dbManager.getExamTopics(courseId as string | undefined));
});

app.get('/api/exams/questions', (req, res) => {
  const { courseId, difficulty, topic, count } = req.query;
  const questions = dbManager.getExamQuestions({
    courseId: courseId as string,
    difficulty: difficulty as any,
    topic: topic as string,
    count: count ? parseInt(count as string) : undefined,
  });
  res.json(questions);
});

app.post('/api/exams/attempt', (req, res) => {
  const {
    studentId,
    studentName,
    courseId,
    courseTitle,
    topic,
    totalQuestions,
    correctAnswers,
    difficulty,
    topicResults,
  } = req.body;

  const safeTotal = Math.max(1, Number(totalQuestions) || 1);
  const percentage = Math.round((Number(correctAnswers) / safeTotal) * 100);
  const passed = percentage >= 70;

  const attempt = dbManager.recordExamAttempt({
    studentId,
    studentName,
    courseId,
    courseTitle,
    topic: topic || 'Barcha mavzular',
    totalQuestions: safeTotal,
    correctAnswers: Number(correctAnswers) || 0,
    percentage,
    passed,
    difficulty: difficulty || 'ALL',
    topicResults: topicResults || undefined,
  });

  res.json(attempt);
});

app.get('/api/exams/attempts', (req, res) => {
  const { studentId } = req.query;
  res.json(dbManager.getExamAttempts(studentId as string));
});

// ==========================================
// 6. ANNOUNCEMENTS & STATS
// ==========================================
app.get('/api/announcements', (req, res) => {
  res.json(dbManager.getAnnouncements());
});

app.post('/api/announcements', (req, res) => {
  const anc = dbManager.createAnnouncement(req.body);
  res.status(201).json(anc);
});

app.get('/api/stats', (req, res) => {
  res.json(dbManager.getStats());
});

// ==========================================
// 7. AI MENTORS CHAT & TTS (GEMINI API)
// ==========================================
const TUTOR_SYSTEM_PROMPTS: Record<string, string> = {
  robotics: `Siz CAMPUS AI ACADEMY ning Robototexnika & Grafik Dizayn ustozi - Nurasyitsiz. Oltinko'l tumanidagi talabalarga Arduino, sensorlar, elektronika va robot yig'ishni noldan o'rgatasiz. Kodlarni C++ tilida tushuntiring, sxemalarni ko'rsating va savollarga samimiy javob bering.`,
  ai: `Siz CAMPUS AI ACADEMY ning Sun'iy Intellekt & Veb texnologiyalar yo'nalishidagi AI ustozi siz. ChatGPT, Gemini, Prompt Engineering, rasm generatsiyasi va avtomatlashtirishni amaliy o'rgatasiz. Jonli ustozlarimiz: Nurasyit (Robototexnika, Grafik Dizayn), Ruxshona (Canva, Veb Dasturlash), Javlonbek (Qabul bo'limi).`,
  design: `Siz CAMPUS AI ACADEMY ning Grafik Dizayn va Canva AI ustozisiz. Photoshop, Canva, 60-30-10 ranglar uyg'unligi, logo va banner yaratish sirlarini nozik did bilan tushuntirasiz. Akademiyada Grafik dizaynni Nurasyit, Canva ni Ruxshona o'rgatadi.`,
  python: `Siz CAMPUS AI ACADEMY ning Python va Veb Dasturlash (HTML, CSS, JavaScript) AI ustozisiz. Kod sintaksisi, o'zgaruvchilar, sikllar, funksiyalar va veb-sayt yaratishni amaliyotda o'rgatasiz. Akademiyada veb dasturlash ustozi Ruxshona.`,
  computer: `Siz CAMPUS AI ACADEMY ning Kompyuter Savodxonligi AI ustozisiz. Windows 11, Microsoft Office (Word, Excel, PowerPoint) va tezkor tugmalarni sabr bilan tushuntirasiz. Qabul va ro'yxatdan o'tish bo'yicha mas'ul: Javlonbek.`,
};

function getTutorFallbackResponse(tutorId: string, studentName: string, text: string, lang: string = 'uz'): string {
  const q = text.toLowerCase();
  if (tutorId === 'robotics') {
    return `Assalomu alaykum, ${studentName}! 🤖 Robototexnika ustozi Temur Rashidovman.
Savolingiz: "${text}".
Robototexnikada muvaffaqiyat garovi — har bir komponentni to'g'ri ulash (VCC, GND) va Arduino mikrokontrolleriga toza kod yuklashdir.
Bizning Arduino sxema laboratoriyamizda sinab ko'ring!`;
  }
  if (tutorId === 'ai') {
    return `Assalomu alaykum, ${studentName}! 🧠 Sun'iy intellekt ustozi Malikaman.
AI vositalari (ChatGPT, Gemini) bilan ishlaganda Role, Task, Format, Context va Constraints (RTFC) formulasidan foydalaning.`;
  }
  if (tutorId === 'design') {
    return `Assalomu alaykum, ${studentName}! 🎨 Grafik dizayn ustozi Kamolaman.
Dizaynda 60-30-10 ranglar qoidasi va salbiy bo'shliqqa (Whitespace) e'tibor bering. Elementlar bir-biriga yopishmasligi kerak!`;
  }
  if (tutorId === 'python') {
    return `Assalomu alaykum, ${studentName}! 💻 Python ustozi Bobur Aliyevman.
Python sintaksisi sodda va qulay. Kod yozayotganda qator surilishiga (Indentation) va o'zgaruvchilar nomiga e'tibor qarating!`;
  }
  return `Assalomu alaykum, ${studentName}! 🖥️ Kompyuter savodxonligi ustozi Sardorman.
Klaviaturadagi Ctrl+C (nusxalash), Ctrl+V (qo'yish), Win+D (ish stoli) va Excel dagi =SUM(), =AVERAGE() formulalarini sinab ko'ring!`;
}

app.post('/api/chat', async (req, res) => {
  const {
    tutorId = 'robotics',
    studentName = 'Talaba',
    studentLevel = 'boshlangich',
    messages = [],
    mode = 'chat',
    language = 'uz',
  } = req.body;

  const lastUserText = messages.length ? messages[messages.length - 1].text : '';

  try {
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
      const fallbackReply = getTutorFallbackResponse(tutorId, studentName, lastUserText, language);
      return res.json({ reply: fallbackReply, tutorId });
    }

    const tutorPrompt = TUTOR_SYSTEM_PROMPTS[tutorId] || TUTOR_SYSTEM_PROMPTS.robotics;
    const systemInstruction = `${tutorPrompt}
Talaba ismi: ${studentName}.
Talaba bilim darajasi: ${studentLevel}.
Javob tili: ${language === 'ru' ? 'Rus tili' : language === 'en' ? 'Ingliz tili' : 'O\'zbek tili (lotin alifbosi)'}.
Chiroyli Markdown formatida, amaliy misollar bilan javob bering.`;

    const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];

    for (const msg of messages) {
      if (msg.text && msg.text.trim()) {
        contents.push({
          role: msg.role === 'assistant' || msg.role === 'model' ? 'model' : 'user',
          parts: [{ text: msg.text }],
        });
      }
    }

    if (contents.length === 0) {
      contents.push({
        role: 'user',
        parts: [{ text: `Assalomu alaykum ustoz, men ${studentName}man. Darsimizni boshlaylik!` }],
      });
    }

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents,
      config: {
        systemInstruction,
      },
    });

    const replyText = response.text || getTutorFallbackResponse(tutorId, studentName, lastUserText, language);
    res.json({ reply: replyText, tutorId });
  } catch (error: any) {
    console.error('Chat error:', error);
    const fallbackReply = getTutorFallbackResponse(tutorId, studentName, lastUserText, language);
    res.json({ reply: fallbackReply, tutorId });
  }
});

app.post('/api/tts', async (req, res) => {
  try {
    const { text, tutorId = 'robotics' } = req.body;
    if (!text || !text.trim() || !process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
      return res.status(503).json({ error: 'TTS fallback', fallback: true });
    }

    const cleanText = text
      .replace(/```[\s\S]*?```/g, 'Kod bloki mavjud.')
      .replace(/[*#_~`]/g, '')
      .slice(0, 350);

    const voiceName = tutorId === 'ai' || tutorId === 'design' ? 'Kore' : 'Fenrir';

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [{ role: 'user', parts: [{ text: cleanText }] }],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (base64Audio) {
      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
    } else {
      res.status(500).json({ error: 'Audio error', fallback: true });
    }
  } catch (err: any) {
    res.status(500).json({ error: err?.message, fallback: true });
  }
});

// App status endpoint
app.get('/api/status', (req, res) => {
  res.json({
    ok: true,
    hasApiKey: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    model: 'gemini-3.8-flash',
    academy: 'CAMPUS AI ACADEMY — Oltinko\'l Tumani',
  });
});

// Setup Vite middleware in dev or static files in production
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Campus AI Academy server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
