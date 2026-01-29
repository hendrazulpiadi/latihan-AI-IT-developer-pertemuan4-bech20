import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import fs from 'fs/promises';
import { GoogleGenAI } from "@google/genai";

const app = express();
const upload = multer({ dest: 'uploads/' });

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const GEMINI_MODEL = "gemini-2.5-flash";

app.use(express.json());

// Helper function to handle generation
async function callGemini(prompt, filePath = null, mimeType = null) {
    let parts = [{ text: prompt }];

    if (filePath && mimeType) {
        const fileData = await fs.readFile(filePath);
        parts.push({
            inlineData: {
                mimeType: mimeType,
                data: fileData.toString('base64')
            }
        });
    }

    try {
        const response = await ai.models.generateContent({
            model: GEMINI_MODEL,
            contents: [{ role: 'user', parts: parts }]
        });

        // Cleanup: remove uploaded file after processing
        if (filePath) await fs.unlink(filePath).catch(console.error);

        // Debug: Log the actual response structure
        console.log("Gemini Raw Response:", JSON.stringify(response, null, 2));

        // robustly check for candidates
        const candidates = response.candidates || response.response?.candidates;

        if (candidates?.[0]?.content?.parts?.[0]?.text) {
            return candidates[0].content.parts[0].text;
        }
        return JSON.stringify(response);
    } catch (error) {
        // Cleanup on error
        if (filePath) await fs.unlink(filePath).catch(console.error);
        console.error("Gemini Error:", error);
        throw error;
    }
}

// 1. Text Route
app.post('/generate-text', async (req, res) => {
    try {
        const { prompt } = req.body;
        if (!prompt) return res.status(400).json({ message: "Prompt required" });
        const result = await callGemini(prompt);
        res.status(200).json({ result });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Helper to handle upload errors
const handleUpload = (fieldName) => (req, res, next) => {
    const uploadMiddleware = upload.single(fieldName);
    uploadMiddleware(req, res, (err) => {
        if (err) {
            console.error("Upload Error:", err);
            return res.status(400).json({ error: err.message });
        }
        next();
    });
};

// 2. Image Route
app.post('/image', handleUpload('image'), async (req, res) => {
    try {
        console.log("--- Image Request Debug ---");
        console.log("Headers:", req.headers['content-type']);
        console.log("Body Keys:", Object.keys(req.body));
        console.log("File:", req.file);

        const { prompt } = req.body;
        if (!req.file) return res.status(400).json({ error: "Image file required" });

        const text = prompt || "Describe this image";
        const result = await callGemini(text, req.file.path, req.file.mimetype);
        res.json({ result });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// 3. Audio Route
app.post('/audio', handleUpload('audio'), async (req, res) => {
    try {
        const { prompt } = req.body;
        if (!req.file) return res.status(400).json({ error: "Audio file required" });

        const text = prompt || "Transcribe this audio";
        const result = await callGemini(text, req.file.path, req.file.mimetype);
        res.json({ result });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// 4. Document Route (PDF, etc)
app.post('/document', handleUpload('document'), async (req, res) => {
    try {
        const { prompt } = req.body;
        if (!req.file) return res.status(400).json({ error: "Document file required" });

        const text = prompt || "Summarize this document";
        const result = await callGemini(text, req.file.path, req.file.mimetype);
        res.json({ result });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Start Server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server ready on http://localhost:${PORT}`));
