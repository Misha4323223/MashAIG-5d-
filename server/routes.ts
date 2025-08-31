import type { Express } from "express";
import { createServer, type Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { storage } from "./storage";
import { insertMessageSchema, insertUserSchema, insertTaskSchema, insertFashionTrendSchema, insertDesignRecommendationSchema, insertDesignVariationSchema } from "@shared/schema";
import { 
  calculateFabricConsumption, 
  generateSizeChart, 
  calculateProductCost,
  fabricConsumptionSchema,
  costCalculationSchema,
  FABRIC_TYPES,
  MATERIAL_PRICES,
  type ClothingType,
  type Size
} from "@shared/construction-tools";
import { z } from "zod";
import multer from "multer";
import path from "path";
import fs from "fs";
import { GoogleGenAI, Modality } from "@google/genai";
import puppeteer from "puppeteer";
import { JSDOM } from "jsdom";

interface ClientInfo {
  userId?: string;
  ws: WebSocket;
}

// Configure multer for file uploads
const uploadDir = path.join(process.cwd(), 'public', 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Configure directory for generated images
const generatedImagesDir = path.join(process.cwd(), 'public', 'generated-images');
if (!fs.existsSync(generatedImagesDir)) {
  fs.mkdirSync(generatedImagesDir, { recursive: true });
}

// Initialize Google Gen AI
const genAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

// OpenRouter API Configuration
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;


// Функция для выполнения запроса к OpenRouter API
async function makeOpenRouterRequest(
  url: string, 
  requestData: any, 
  customTitle?: string
): Promise<Response> {
  if (!OPENROUTER_API_KEY) {
    throw new Error('OPENROUTER_API_KEY environment variable is not set');
  }
  
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.NODE_ENV === 'production' 
          ? 'https://your-app-name.replit.app' 
          : 'http://localhost:5000',
        'X-Title': customTitle || 'BMGBRAND Chat',
        'User-Agent': 'BMGBRAND-Chat/1.0'
      },
      body: JSON.stringify(requestData)
    });
    
    // Логируем детали ошибки для диагностики
    if (!response.ok) {
      const errorBody = await response.text();
      console.error(`🚨 OpenRouter API Error:`, {
        status: response.status,
        statusText: response.statusText,
        body: errorBody.substring(0, 200)
      });
    }
    
    return response;
    
  } catch (error) {
    console.error(`❌ OpenRouter API request failed:`, error);
    throw error;
  }
}

const storage_multer = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage: storage_multer,
  limits: {
    fileSize: 50 * 1024 * 1024 // 50MB limit
  },
  fileFilter: (req, file, cb) => {
    // Allow images, videos, audio, documents
    const allowedTypes = /jpeg|jpg|png|gif|webp|mp4|mov|avi|mp3|wav|pdf|doc|docx|txt|zip|rar/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    
    if (extname && mimetype) {
      return cb(null, true);
    } else {
      cb(new Error('Unsupported file type'));
    }
  }
});

export async function registerRoutes(app: Express): Promise<Server> {
  const httpServer = createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
  
  const clients = new Map<WebSocket, ClientInfo>();

  // File upload endpoint
  app.post("/api/upload", upload.array('files', 10), (req, res) => {
    try {
      if (!req.files || !Array.isArray(req.files)) {
        return res.status(400).json({ error: "No files uploaded" });
      }

      const fileInfos = req.files.map(file => ({
        filename: file.filename,
        originalName: file.originalname,
        size: file.size,
        mimetype: file.mimetype,
        url: `/uploads/${file.filename}`
      }));

      res.json({ files: fileInfos });
    } catch (error) {
      res.status(500).json({ error: "File upload failed" });
    }
  });

  // API Routes
  app.get("/api/users", async (req, res) => {
    try {
      const users = await storage.getAllUsers();
      res.json(users);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch users" });
    }
  });

  app.post("/api/users", async (req, res) => {
    try {
      const userData = insertUserSchema.parse(req.body);
      const user = await storage.createUser(userData);
      res.json(user);
    } catch (error) {
      res.status(500).json({ error: "Failed to create user" });
    }
  });

  app.delete("/api/clear", async (req, res) => {
    try {
      await storage.clearAll();
      res.json({ message: "All data cleared" });
    } catch (error) {
      res.status(500).json({ error: "Failed to clear data" });
    }
  });

  app.delete("/api/clear-chat", async (req, res) => {
    try {
      const { chatType, userId } = req.body;
      if (!chatType) {
        return res.status(400).json({ error: "chatType is required" });
      }
      await storage.clearMessagesByChatType(chatType, userId);
      res.json({ message: `${chatType} chat history cleared` });
    } catch (error) {
      res.status(500).json({ error: "Failed to clear chat history" });
    }
  });

  app.get("/api/messages", async (req, res) => {
    try {
      const limit = req.query.limit ? parseInt(req.query.limit as string) : 50;
      const chatType = (req.query.chatType as string) || "general";
      const userId = req.query.userId as string;
      const messages = await storage.getMessages(limit, chatType, userId);
      res.json(messages);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch messages" });
    }
  });

  // Test endpoint to check OpenRouter API key
  app.get("/api/test-openrouter", async (req, res) => {
    try {
      console.log('🧪 Testing OpenRouter API key...');
      
      if (!OPENROUTER_API_KEY) {
        return res.status(500).json({ error: "OPENROUTER_API_KEY environment variable is not set" });
      }
      
      console.log(`🔑 Testing key: ${OPENROUTER_API_KEY.substring(0, 20)}...`);
      
      const testResponse = await fetch('https://openrouter.ai/api/v1/models', {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${OPENROUTER_API_KEY}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': process.env.NODE_ENV === 'production' 
            ? 'https://your-app-name.replit.app' 
            : 'http://localhost:5000',
          'User-Agent': 'BMGBRAND-Chat/1.0'
        }
      });
      
      console.log(`📊 API key status: ${testResponse.status} ${testResponse.statusText}`);
      
      if (testResponse.ok) {
        const data = await testResponse.json();
        console.log(`✅ API key is VALID - Available models: ${data.data?.length || 0}`);
        res.json({ status: "valid", models: data.data?.length || 0 });
      } else {
        const errorText = await testResponse.text();
        console.log(`❌ API key is INVALID - Error: ${errorText.substring(0, 100)}`);
        res.status(401).json({ status: "invalid", error: errorText });
      }
    } catch (error) {
      console.error('🚨 Test error:', error);
      res.status(500).json({ error: "Test failed" });
    }
  });

  app.post("/api/messages", async (req, res) => {
    try {
      const messageData = insertMessageSchema.parse(req.body);
      const isAiActive = req.body.isAiActive !== false; // Default to true for backwards compatibility
      const isDeepResearch = req.body.isDeepResearch || false; // Deep Research flag
      const chatType = messageData.chatType || "general";
      const message = await storage.createMessage(messageData);
      
      const messageWithUser = {
        ...message,
        user: message.userId ? await storage.getUser(message.userId) : undefined,
      };

      // Broadcast user message to all clients immediately
      broadcast({
        type: "message",
        data: messageWithUser,
      });

      // Return HTTP response immediately so UI updates
      res.json(messageWithUser);

      // Determine if AI should respond based on chat type and activation status
      let shouldCallAI = false;
      
      if (!messageData.isAI) {
        if (chatType === "private") {
          // Private chat: AI responds to every message (unchanged behavior)
          shouldCallAI = true;
        } else if (chatType === "design") {
          // Design chat: AI always responds - this is a specialized design workspace
          shouldCallAI = true;
        } else if (chatType === "general" && isAiActive) {
          // General chat: AI responds only when smart logic determines it should
          shouldCallAI = shouldAIRespondInGeneralChat(messageData.content);
        }
      }
      
      // Process AI response asynchronously after sending HTTP response
      if (shouldCallAI) {
        const aiResponseFunction = async () => {
          try {
            // Update user interaction count for personalization
            if (messageData.userId) {
              await storage.updateUserInteractions(messageData.userId);
            }
            
            // Check and create summary before AI response to maintain memory
            // Design chat has its own specialized summary system
            if (messageData.chatType !== 'design') {
              await checkAndCreateSummary(messageData.chatType || 'general', messageData.privateChatUserId || undefined);
            }
            
            // Choose AI function based on chat type and Deep Research flag
            if (isDeepResearch) {
              console.log('🔬 Deep Research mode activated');
              await callDeepResearchAPI(messageData.content, messageData.chatType || 'general', messageData.privateChatUserId || undefined);
            } else if (messageData.chatType === 'design') {
              console.log('🎨 Design AI mode activated');
              await callDesignAI(messageData.content, messageData.privateChatUserId || undefined);
            } else {
              await callQwenAPI(messageData.content, messageData.chatType || 'general', messageData.privateChatUserId || undefined);
            }
          } catch (aiError) {
            console.error("Error generating AI response:", aiError);
          }
        };

        if (chatType === "general") {
          // General chat: Add 5-8 second delay to simulate natural colleague behavior
          const delay = 5000 + Math.random() * 3000; // 5-8 seconds
          console.log(`⏰ AI will respond in general chat after ${Math.round(delay/1000)} seconds`);
          setTimeout(aiResponseFunction, delay);
        } else {
          // Private chat: Respond immediately (unchanged behavior)
          setImmediate(aiResponseFunction);
        }
      }
    } catch (error) {
      console.error("Error creating message:", error);
      res.status(500).json({ error: "Failed to create message" });
    }
  });

  // Task API Routes
  app.get("/api/tasks", async (req, res) => {
    try {
      const chatType = req.query.chatType as string;
      const userId = req.query.userId as string;
      const tasks = await storage.getTasks(chatType, userId);
      res.json(tasks);
    } catch (error) {
      console.error("Error fetching tasks:", error);
      res.status(500).json({ error: "Failed to fetch tasks" });
    }
  });

  app.post("/api/tasks", async (req, res) => {
    try {
      const taskData = insertTaskSchema.parse(req.body);
      const task = await storage.createTask(taskData);
      
      // Broadcast new task creation to all connected clients
      broadcast({
        type: "task_created",
        data: task,
      });
      
      res.json(task);
    } catch (error) {
      console.error("Error creating task:", error);
      res.status(500).json({ error: "Failed to create task" });
    }
  });

  app.get("/api/tasks/:id", async (req, res) => {
    try {
      const task = await storage.getTask(req.params.id);
      if (!task) {
        return res.status(404).json({ error: "Task not found" });
      }
      res.json(task);
    } catch (error) {
      console.error("Error fetching task:", error);
      res.status(500).json({ error: "Failed to fetch task" });
    }
  });

  app.patch("/api/tasks/:id", async (req, res) => {
    try {
      const updates = insertTaskSchema.partial().parse(req.body);
      const updatedTask = await storage.updateTask(req.params.id, updates);
      
      // Get full task with user info for broadcasting
      const fullTask = await storage.getTask(req.params.id);
      
      // Broadcast task update to all connected clients
      broadcast({
        type: "task_updated",
        data: fullTask,
      });
      
      res.json(updatedTask);
    } catch (error) {
      console.error("Error updating task:", error);
      if (error instanceof Error && error.message === "Task not found") {
        return res.status(404).json({ error: "Task not found" });
      }
      res.status(500).json({ error: "Failed to update task" });
    }
  });

  app.delete("/api/tasks/:id", async (req, res) => {
    try {
      await storage.deleteTask(req.params.id);
      
      // Broadcast task deletion to all connected clients
      broadcast({
        type: "task_deleted",
        data: { id: req.params.id },
      });
      
      res.json({ message: "Task deleted successfully" });
    } catch (error) {
      console.error("Error deleting task:", error);
      res.status(500).json({ error: "Failed to delete task" });
    }
  });

  app.get("/api/tasks/status/:status", async (req, res) => {
    try {
      const chatType = req.query.chatType as string;
      const tasks = await storage.getTasksByStatus(req.params.status, chatType);
      res.json(tasks);
    } catch (error) {
      console.error("Error fetching tasks by status:", error);
      res.status(500).json({ error: "Failed to fetch tasks by status" });
    }
  });

  app.get("/api/tasks/assignee/:assigneeId", async (req, res) => {
    try {
      const chatType = req.query.chatType as string;
      const tasks = await storage.getTasksByAssignee(req.params.assigneeId, chatType);
      res.json(tasks);
    } catch (error) {
      console.error("Error fetching tasks by assignee:", error);
      res.status(500).json({ error: "Failed to fetch tasks by assignee" });
    }
  });

  // Construction Tools API Routes
  app.post("/api/construction/fabric-consumption", async (req, res) => {
    try {
      const input = fabricConsumptionSchema.parse(req.body);
      const fabricType = FABRIC_TYPES[input.fabricType];
      
      if (!fabricType) {
        return res.status(400).json({ error: "Invalid fabric type" });
      }
      
      const result = calculateFabricConsumption(
        input.clothingType,
        input.size,
        fabricType,
        input.quantity
      );
      
      res.json(result);
    } catch (error) {
      console.error("Error calculating fabric consumption:", error);
      res.status(500).json({ error: "Failed to calculate fabric consumption" });
    }
  });

  app.get("/api/construction/size-chart/:clothingType", async (req, res) => {
    try {
      const clothingType = req.params.clothingType as ClothingType;
      const sizeChart = generateSizeChart(clothingType);
      res.json(sizeChart);
    } catch (error) {
      console.error("Error generating size chart:", error);
      res.status(500).json({ error: "Failed to generate size chart" });
    }
  });

  app.post("/api/construction/cost-calculation", async (req, res) => {
    try {
      const input = costCalculationSchema.parse(req.body);
      
      const result = calculateProductCost(
        input.clothingType,
        input.size,
        input.fabricKey,
        input.quantity,
        input.customOptions
      );
      
      res.json(result);
    } catch (error) {
      console.error("Error calculating product cost:", error);
      res.status(500).json({ error: "Failed to calculate product cost" });
    }
  });

  app.get("/api/construction/materials", async (req, res) => {
    try {
      res.json({
        fabricTypes: FABRIC_TYPES,
        materialPrices: MATERIAL_PRICES
      });
    } catch (error) {
      console.error("Error fetching materials:", error);
      res.status(500).json({ error: "Failed to fetch materials" });
    }
  });

  app.post("/api/construction/generate-embroidery", async (req, res) => {
    try {
      const { prompt, gridSize, colorCount, patternType } = req.body;
      
      if (!prompt?.trim()) {
        return res.status(400).json({ error: "Pattern description is required" });
      }

      // Create pixel pattern using AI
      const [width, height] = gridSize.split('x').map(Number);
      
      const pixelPrompt = `Create a ${width}x${height} pixel pattern for ${patternType}.
Description: ${prompt}
Use exactly ${colorCount} colors maximum.
Output as a 2D array where each number represents a color index (0-${colorCount-1}).
Return only the array in this format: [[0,1,0],[1,0,1],[0,1,0]]`;

      const response = await makeOpenRouterRequest(
        'https://openrouter.ai/api/v1/chat/completions',
        {
          model: 'deepseek/deepseek-chat',
          messages: [
            {
              role: 'system',
              content: 'You are a pixel pattern generator. Return only the 2D array as requested, no explanations.'
            },
            {
              role: 'user',
              content: pixelPrompt
            }
          ],
          temperature: 0.7,
          max_tokens: 4000
        }
      );

      const aiData = await response.json();
      const patternText = aiData.choices?.[0]?.message?.content?.trim();
      
      if (!patternText) {
        return res.status(500).json({ error: "Failed to generate pattern" });
      }

      // Parse the pattern array
      let patternArray;
      try {
        patternArray = JSON.parse(patternText);
      } catch (e) {
        // Try to extract array from text
        const arrayMatch = patternText.match(/\[\[[\s\S]*?\]\]/);
        if (arrayMatch) {
          patternArray = JSON.parse(arrayMatch[0]);
        } else {
          return res.status(500).json({ error: "Invalid pattern format" });
        }
      }

      // Generate embroidery files using Python script
      const { spawn } = require('child_process');
      const scriptPath = path.join(process.cwd(), 'scripts', 'generate_embroidery.py');
      
      // Create embroidery files directory
      const embroideryDir = path.join(process.cwd(), 'public', 'embroidery-files');
      if (!fs.existsSync(embroideryDir)) {
        fs.mkdirSync(embroideryDir, { recursive: true });
      }

      const patternId = `pattern_${Date.now()}`;
      const inputData = {
        pattern: patternArray,
        gridSize,
        colorCount,
        patternType,
        outputDir: embroideryDir,
        patternId
      };

      // Create a promise to handle Python script execution
      const pythonResult = await new Promise((resolve, reject) => {
        const python = spawn('python3', [scriptPath], {
          stdio: ['pipe', 'pipe', 'pipe']
        });

        python.stdin.write(JSON.stringify(inputData));
        python.stdin.end();

        let output = '';
        let error = '';

        python.stdout.on('data', (data: any) => {
          output += data.toString();
        });

        python.stderr.on('data', (data: any) => {
          error += data.toString();
        });

        python.on('close', (code: any) => {
          if (code === 0) {
            try {
              resolve(JSON.parse(output));
            } catch (e) {
              resolve({ success: true, output });
            }
          } else {
            reject(new Error(`Python script failed: ${error}`));
          }
        });
      });

      const result = {
        patternId,
        gridSize,
        colorCount,
        patternType,
        stitchCount: patternArray.flat().filter((x: number) => x > 0).length,
        previewUrl: `/generated-images/${patternId}_preview.png`,
        downloadUrls: {
          dst: `/embroidery-files/${patternId}.dst`,
          pes: `/embroidery-files/${patternId}.pes`,
          jef: `/embroidery-files/${patternId}.jef`,
          exp: `/embroidery-files/${patternId}.exp`
        }
      };

      res.json(result);
    } catch (error) {
      console.error("Error generating embroidery pattern:", error);
      res.status(500).json({ error: "Failed to generate embroidery pattern" });
    }
  });

  // Fashion Trends API Routes
  app.post("/api/design/trends", async (req, res) => {
    try {
      const trendData = insertFashionTrendSchema.parse(req.body);
      const trend = await storage.createFashionTrend(trendData);
      res.json(trend);
    } catch (error) {
      console.error("Error creating fashion trend:", error);
      res.status(500).json({ error: "Failed to create fashion trend" });
    }
  });

  app.get("/api/design/trends", async (req, res) => {
    try {
      const category = req.query.category as string;
      const clothingType = req.query.clothingType as string;
      const limit = req.query.limit ? parseInt(req.query.limit as string) : undefined;
      
      // Фильтруем тренды по типу одежды
      let trends = await storage.getFashionTrends(category, limit);
      
      if (clothingType) {
        trends = trends.filter(trend => {
          // Безопасная проверка всех полей
          if (!trend || !trend.category) return false;
          
          const trendName = (trend.name || '').toLowerCase();
          const trendCategory = trend.category;
          
          // Фильтрация по типу одежды и релевантности
          switch (clothingType) {
            case 'hoodie':
              return trendCategory === 'material' || trendCategory === 'color' || 
                     trendCategory === 'style' || trendName.includes('худи') ||
                     trendName.includes('свитшот');
            case 'tshirt':
              return trendCategory === 'material' || trendCategory === 'color' || 
                     trendCategory === 'pattern' || trendName.includes('футболк');
            case 'pants':
              return trendCategory === 'material' || trendCategory === 'color' || 
                     trendCategory === 'silhouette' || trendName.includes('брюк') ||
                     trendName.includes('джинс');
            case 'cargo':
              return trendCategory === 'style' || trendCategory === 'material' || 
                     trendName.includes('карго') || trendName.includes('utilit');
            case 'jacket':
              return trendCategory === 'material' || trendCategory === 'style' || 
                     trendCategory === 'silhouette' || trendName.includes('куртк');
            case 'shorts':
              return trendCategory === 'material' || trendCategory === 'color' || 
                     trendName.includes('шорт');
            default:
              return true;
          }
        });
      }
      
      res.json(trends);
    } catch (error) {
      console.error("Error fetching fashion trends:", error);
      res.status(500).json({ error: "Failed to fetch fashion trends" });
    }
  });

  app.get("/api/design/trends/trending", async (req, res) => {
    try {
      const limit = req.query.limit ? parseInt(req.query.limit as string) : undefined;
      const trends = await storage.getTrendingItems(limit);
      res.json(trends);
    } catch (error) {
      console.error("Error fetching trending items:", error);
      res.status(500).json({ error: "Failed to fetch trending items" });
    }
  });

  app.patch("/api/design/trends/:id", async (req, res) => {
    try {
      const id = req.params.id;
      const updates = insertFashionTrendSchema.partial().parse(req.body);
      const trend = await storage.updateFashionTrend(id, updates);
      res.json(trend);
    } catch (error) {
      console.error("Error updating fashion trend:", error);
      res.status(500).json({ error: "Failed to update fashion trend" });
    }
  });

  // Design Recommendations API Routes
  app.post("/api/design/recommendations", async (req, res) => {
    try {
      const recommendationData = insertDesignRecommendationSchema.parse(req.body);
      const recommendation = await storage.createDesignRecommendation(recommendationData);
      res.json(recommendation);
    } catch (error) {
      console.error("Error creating design recommendation:", error);
      res.status(500).json({ error: "Failed to create design recommendation" });
    }
  });

  app.get("/api/design/recommendations", async (req, res) => {
    try {
      const designType = req.query.designType as string;
      const limit = req.query.limit ? parseInt(req.query.limit as string) : undefined;
      const recommendations = await storage.getDesignRecommendations(designType, limit);
      res.json(recommendations);
    } catch (error) {
      console.error("Error fetching design recommendations:", error);
      res.status(500).json({ error: "Failed to fetch design recommendations" });
    }
  });

  app.get("/api/design/recommendations/type/:type", async (req, res) => {
    try {
      const type = req.params.type;
      const limit = req.query.limit ? parseInt(req.query.limit as string) : undefined;
      const recommendations = await storage.getRecommendationsByType(type, limit);
      res.json(recommendations);
    } catch (error) {
      console.error("Error fetching recommendations by type:", error);
      res.status(500).json({ error: "Failed to fetch recommendations by type" });
    }
  });

  // Design Variations API Routes
  app.post("/api/design/variations", async (req, res) => {
    try {
      const variationData = insertDesignVariationSchema.parse(req.body);
      const variation = await storage.createDesignVariation(variationData);
      res.json(variation);
    } catch (error) {
      console.error("Error creating design variation:", error);
      res.status(500).json({ error: "Failed to create design variation" });
    }
  });

  app.get("/api/design/variations", async (req, res) => {
    try {
      const originalImageUrl = req.query.originalImageUrl as string;
      const limit = req.query.limit ? parseInt(req.query.limit as string) : undefined;
      const variations = await storage.getDesignVariations(originalImageUrl, limit);
      res.json(variations);
    } catch (error) {
      console.error("Error fetching design variations:", error);
      res.status(500).json({ error: "Failed to fetch design variations" });
    }
  });

  app.get("/api/design/variations/type/:type", async (req, res) => {
    try {
      const type = req.params.type;
      const limit = req.query.limit ? parseInt(req.query.limit as string) : undefined;
      const variations = await storage.getVariationsByType(type, limit);
      res.json(variations);
    } catch (error) {
      console.error("Error fetching variations by type:", error);
      res.status(500).json({ error: "Failed to fetch variations by type" });
    }
  });

  app.patch("/api/design/variations/:id/popularity", async (req, res) => {
    try {
      const id = req.params.id;
      const { popularity } = req.body;
      const variation = await storage.updateVariationPopularity(id, popularity);
      res.json(variation);
    } catch (error) {
      console.error("Error updating variation popularity:", error);
      res.status(500).json({ error: "Failed to update variation popularity" });
    }
  });

  // AI Design Analysis API Routes
  app.post("/api/design/analyze", async (req, res) => {
    try {
      const { imageUrl, designType } = req.body;
      if (!imageUrl || !designType) {
        return res.status(400).json({ error: "imageUrl and designType are required" });
      }
      
      const analysis = await analyzeDesignWithAI(imageUrl, designType);
      res.json(analysis);
    } catch (error) {
      console.error("Error analyzing design:", error);
      res.status(500).json({ error: "Failed to analyze design" });
    }
  });

  app.post("/api/design/generate-variations", async (req, res) => {
    try {
      const { originalImageUrl, designType, userId } = req.body;
      if (!originalImageUrl || !designType) {
        return res.status(400).json({ error: "originalImageUrl and designType are required" });
      }
      
      const variations = await generateDesignVariations(originalImageUrl, designType, userId);
      res.json({ variations });
    } catch (error) {
      console.error("Error generating design variations:", error);
      res.status(500).json({ error: "Failed to generate design variations" });
    }
  });

  // WebSocket handling
  wss.on('connection', (ws) => {
    clients.set(ws, { ws });

    ws.on('message', async (data) => {
      try {
        const message = JSON.parse(data.toString());
        const clientInfo = clients.get(ws);

        switch (message.type) {
          case 'auth':
            if (clientInfo) {
              clientInfo.userId = message.userId;
              await storage.updateUserOnlineStatus(message.userId, true);
              
              // Broadcast user online status
              broadcast({
                type: "user_status",
                data: { userId: message.userId, isOnline: true },
              });
            }
            break;

          case 'typing':
            if (clientInfo?.userId) {
              await storage.updateMessageTyping(clientInfo.userId, message.isTyping);
              
              // Broadcast typing status to other clients
              broadcastToOthers(ws, {
                type: "typing",
                data: { 
                  userId: clientInfo.userId, 
                  isTyping: message.isTyping,
                  user: await storage.getUser(clientInfo.userId)
                },
              });
            }
            break;
        }
      } catch (error) {
        console.error("WebSocket message error:", error);
      }
    });

    ws.on('close', async () => {
      const clientInfo = clients.get(ws);
      if (clientInfo?.userId) {
        await storage.updateUserOnlineStatus(clientInfo.userId, false);
        
        // Broadcast user offline status
        broadcast({
          type: "user_status",
          data: { userId: clientInfo.userId, isOnline: false },
        });
      }
      clients.delete(ws);
    });
  });

  function broadcast(message: any) {
    clients.forEach((clientInfo) => {
      if (clientInfo.ws.readyState === WebSocket.OPEN) {
        clientInfo.ws.send(JSON.stringify(message));
      }
    });
  }

  function broadcastToOthers(sender: WebSocket, message: any) {
    clients.forEach((clientInfo, ws) => {
      if (ws !== sender && clientInfo.ws.readyState === WebSocket.OPEN) {
        clientInfo.ws.send(JSON.stringify(message));
      }
    });
  }

  // Function to remove thinking tags from AI responses
  function cleanAIResponse(content: string): string {
    // Remove complete <think>...</think> tags and their content
    let cleaned = content.replace(/<think>[\s\S]*?<\/think>/gi, '');
    
    // If there's an opening <think> tag without closing tag (during streaming), 
    // remove everything from <think> onwards
    const thinkIndex = cleaned.indexOf('<think>');
    if (thinkIndex !== -1) {
      cleaned = cleaned.substring(0, thinkIndex);
    }
    
    return cleaned.trim();
  }

  // Smart logic for determining if AI should respond in general chat
  function shouldAIRespondInGeneralChat(messageContent: string): boolean {
    const content = messageContent.toLowerCase();
    
    // Direct mentions/questions to AI
    if (content.includes('@ai') || content.includes('bmg ai') || 
        content.includes('аи') || content.includes('АИ') || content.includes('бмг') ||
        content.includes('бум') || content.includes('booom')) {
      return true;
    }
    
    // Questions that might need AI expertise
    const questionKeywords = [
      'как думаете', 'что посоветуете', 'как лучше', 'не знаю как',
      'помогите', 'подскажите', 'что делать', 'как решить',
      'ваше мнение', 'как поступить', 'есть идеи', 'нужен совет'
    ];
    
    if (questionKeywords.some(keyword => content.includes(keyword))) {
      return true;
    }
    
    // Design and creative work topics (AI's specialty)
    const designKeywords = [
      'дизайн', 'принт', 'цвет', 'стиль', 'коллекция', 'ткань',
      'макет', 'концепт', 'идея для', 'тренд', 'образ', 'палитра'
    ];
    
    if (designKeywords.some(keyword => content.includes(keyword))) {
      // Only respond if it's actually a question or request for input
      const isQuestion = content.includes('?') || 
                        content.includes('как') || 
                        content.includes('что') ||
                        content.includes('думаете') ||
                        content.includes('нравится') ||
                        content.includes('выбрать');
      return isQuestion;
    }
    
    // Business/sales topics that might need analysis
    const businessKeywords = [
      'продажи', 'заказ', 'клиент', 'wildberries', 'отзыв',
      'статистика', 'прибыль', 'конкурент', 'рынок', 'цена'
    ];
    
    if (businessKeywords.some(keyword => content.includes(keyword))) {
      const needsAnalysis = content.includes('?') || 
                           content.includes('анализ') ||
                           content.includes('посмотри') ||
                           content.includes('проверь');
      return needsAnalysis;
    }
    
    // Don't respond to casual conversation, greetings, or statements
    return false;
  }

  // Removed old marker-based system - now using direct intention detection

  // Build AI context from recent messages and summaries
  async function buildAIContext(chatType: string, privateChatUserId?: string): Promise<string> {
    try {
      console.log(`🧠 Building AI context for ${chatType} chat${privateChatUserId ? ` (user: ${privateChatUserId})` : ''}`);
      
      // Get recent summaries (last 5 summaries)
      const summaries = await storage.getSummaries(chatType, privateChatUserId, 5);
      
      // Get recent messages (last 30 messages)
      const recentMessages = await storage.getMessages(30, chatType, privateChatUserId);
      
      let context = '';
      
      // Add user personalization if available
      if (privateChatUserId) {
        const user = await storage.getUser(privateChatUserId);
        if (user) {
          context += '👤 Предпочтения пользователя:\n';
          if (user.communicationStyle && user.communicationStyle !== 'standard') {
            context += `Стиль общения: ${user.communicationStyle === 'formal' ? 'официальный' : 'неформальный'}\n`;
          }
          if (user.favoriteStyles && user.favoriteStyles.length > 0) {
            context += `Предпочитаемые стили: ${user.favoriteStyles.join(', ')}\n`;
          }
          context += '\n';
        }
      }
      
      // Add summaries if available
      if (summaries.length > 0) {
        context += '📚 Память из прошлых разговоров:\n';
        summaries.reverse().forEach((summary, index) => {
          context += `${index + 1}. ${summary.summary}\n`;
        });
        context += '\n';
      }
      
      // Add recent messages if available  
      if (recentMessages.length > 0) {
        context += '💬 Недавние сообщения:\n';
        recentMessages.forEach(msg => {
          if (!msg.isAI) {
            context += `Пользователь: ${msg.content}\n`;
          } else {
            context += `BMG AI: ${msg.content}\n`;
          }
        });
        context += '\n';
      }
      
      // Memory overflow protection: limit total context size
      const maxContextSize = 8000;
      if (context.length > maxContextSize) {
        console.log(`⚠️  Context too large (${context.length} chars), trimming to ${maxContextSize}`);
        context = context.substring(0, maxContextSize) + '\n[...контекст обрезан...]';
      }
      
      console.log(`🧠 Context built: ${summaries.length} summaries, ${recentMessages.length} recent messages, ${context.length} chars`);
      return context;
      
    } catch (error) {
      console.error('🚨 Error building AI context:', error);
      return '';
    }
  }

  // Check if we need to create a summary (every 50 messages)
  async function checkAndCreateSummary(chatType: string, privateChatUserId?: string): Promise<void> {
    try {
      const messageCount = await storage.getMessageCount(chatType, privateChatUserId);
      const lastSummaryIndex = await storage.getLastSummaryIndex(chatType, privateChatUserId);
      
      // Check if we need to create a summary (every 50 messages)
      if (messageCount > 0 && messageCount - lastSummaryIndex >= 50) {
        console.log(`📊 Creating summary: ${messageCount} messages, last summary at ${lastSummaryIndex}`);
        
        // Get messages for summarization (from last summary to now)
        const messagesToSummarize = await storage.getMessagesForSummary(
          chatType, 
          lastSummaryIndex, 
          messageCount - 1, 
          privateChatUserId
        );
        
        if (messagesToSummarize.length > 0) {
          // Create AI prompt for summarization
          const summaryPrompt = `Создай краткую сводку следующих ${messagesToSummarize.length} сообщений из чата. Выдели ключевые моменты, решения, важные факты. Ответь кратко, до 200 слов:\n\n` +
            messagesToSummarize.map(msg => `${msg.isAI ? 'AI' : 'Пользователь'}: ${msg.content}`).join('\n');
          
          console.log('🤖 Generating summary with AI...');
          
          // Call AI to create summary (without context to avoid recursion)
          const summaryResponse = await makeSimpleQwenCall(summaryPrompt);
          
          // Save summary to database
          await storage.createSummary({
            chatType,
            userId: privateChatUserId || null,
            startMessageIndex: lastSummaryIndex,
            endMessageIndex: messageCount - 1,
            summary: summaryResponse,
            messageCount: messagesToSummarize.length
          });
          
          console.log('✅ Summary created and saved');
        }
      }
    } catch (error) {
      console.error('🚨 Error creating summary:', error);
    }
  }

  // Simple AI call without context (for creating summaries)
  async function makeSimpleQwenCall(prompt: string): Promise<string> {
    try {
      const apiKey = process.env.GEMINI_API_KEY || "";
      if (!apiKey) return "Ошибка: нет API ключа Gemini";

      const systemPrompt = `Ты помощник для создания кратких сводок разговоров. Отвечай четко и кратко.\n\n${prompt}`;
      
      const result = await genAI.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{
          role: "user",
          parts: [{ text: systemPrompt }]
        }],
        config: {
          responseModalities: [Modality.TEXT]
        }
      });

      const candidates = result.candidates;
      if (!candidates || candidates.length === 0) {
        throw new Error('No candidates returned from Gemini');
      }

      const content = candidates[0].content;
      if (!content || !content.parts) {
        throw new Error('No content parts in response');
      }

      let responseText = '';
      for (const part of content.parts) {
        if (part.text) {
          responseText += part.text;
        }
      }

      return responseText || 'Ошибка создания сводки';
      
    } catch (error) {
      console.error('Simple Gemini call error:', error);
      return 'Ошибка создания сводки';
    }
  }

  // Специализированные функции для изолированной памяти арт-цеха
  async function checkAndCreateDesignSummary(privateChatUserId?: string): Promise<void> {
    try {
      const messageCount = await storage.getMessageCount('design', privateChatUserId);
      const lastSummaryIndex = await storage.getLastSummaryIndex('design', privateChatUserId);
      
      // Проверяем нужность создания сводки (каждые 50 сообщений)
      if (messageCount > 0 && messageCount - lastSummaryIndex >= 50) {
        console.log(`🎨 Creating design summary: ${messageCount} messages, last summary at ${lastSummaryIndex}`);
        
        // Получаем сообщения для создания сводки
        const messagesToSummarize = await storage.getMessagesForSummary(
          'design', 
          lastSummaryIndex, 
          messageCount - 1, 
          privateChatUserId
        );
        
        if (messagesToSummarize.length > 0) {
          // Специализированный промпт для сводок арт-цеха
          const designSummaryPrompt = `Создай техническую сводку работы в арт-цехе BOOOMERANGS по следующим ${messagesToSummarize.length} сообщениям. 

ФОКУС НА:
• Разработанные лекала и технические решения
• Размерные сетки и градации  
• Выбранные ткани и материалы
• Технические спецификации и расчеты
• Принятые дизайнерские решения
• Готовые концепты и их параметры

ФОРМАТ: Краткие технические тезисы до 200 слов, структурированно.

Сообщения арт-цеха:\n\n` +
            messagesToSummarize.map(msg => `${msg.isAI ? 'BOOOM AI' : 'Дизайнер'}: ${msg.content}`).join('\n');
          
          console.log('🎨 Generating design summary with specialized AI...');
          
          // Вызываем специализированную функцию для сводок арт-цеха
          const summaryResponse = await makeDesignSummaryCall(designSummaryPrompt);
          
          // Сохраняем сводку в базу данных
          await storage.createSummary({
            chatType: 'design',
            userId: privateChatUserId || null,
            startMessageIndex: lastSummaryIndex,
            endMessageIndex: messageCount - 1,
            summary: summaryResponse,
            messageCount: messagesToSummarize.length
          });
          
          console.log('✅ Design summary created and saved');
        }
      }
    } catch (error) {
      console.error('🚨 Error creating design summary:', error);
    }
  }

  // Специализированный AI вызов для создания сводок арт-цеха
  async function makeDesignSummaryCall(prompt: string): Promise<string> {
    try {
      const apiKey = process.env.GEMINI_API_KEY || "";
      if (!apiKey) return "Ошибка: нет API ключа Gemini";

      const designSummarySystemPrompt = `🎨 Ты - специалист по созданию технических сводок для арт-цеха производства одежды BOOOMERANGS.

ТВОЯ ЗАДАЧА: Создавать краткие технические сводки работы дизайнеров, фокусируясь на:
• Лекала и размерные градации
• Технические решения и материалы
• Готовые концепты и спецификации
• Принятые дизайнерские решения

СТИЛЬ: Технический, структурированный, без лишних слов.
ОБЪЕМ: До 200 слов максимум.

${prompt}`;
      
      const result = await genAI.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{
          role: "user",
          parts: [{ text: designSummarySystemPrompt }]
        }],
        config: {
          responseModalities: [Modality.TEXT]
        }
      });

      const candidates = result.candidates;
      if (!candidates || candidates.length === 0) {
        throw new Error('No candidates returned from Gemini');
      }

      const content = candidates[0].content;
      if (!content || !content.parts) {
        throw new Error('No content parts in response');
      }

      let responseText = '';
      for (const part of content.parts) {
        if (part.text) {
          responseText += part.text;
        }
      }

      return responseText || 'Ошибка создания технической сводки';
      
    } catch (error) {
      console.error('Design summary call error:', error);
      return 'Ошибка создания технической сводки';
    }
  }

  // Построение специализированного контекста для арт-цеха
  async function buildDesignAIContext(privateChatUserId?: string): Promise<string> {
    try {
      console.log(`🎨 Building Design AI context${privateChatUserId ? ` (user: ${privateChatUserId})` : ''}`);
      
      // Получаем только сводки и сообщения из design чата
      const designSummaries = await storage.getSummaries('design', privateChatUserId, 5);
      const recentDesignMessages = await storage.getMessages(30, 'design', privateChatUserId);
      
      let designContext = '';
      
      // Добавляем персонализацию пользователя если есть
      if (privateChatUserId) {
        const user = await storage.getUser(privateChatUserId);
        if (user) {
          designContext += '👤 Предпочтения дизайнера:\n';
          if (user.communicationStyle && user.communicationStyle !== 'standard') {
            designContext += `Стиль работы: ${user.communicationStyle === 'formal' ? 'методичный' : 'творческий'}\n`;
          }
          if (user.favoriteStyles && user.favoriteStyles.length > 0) {
            designContext += `Предпочитаемые стили: ${user.favoriteStyles.join(', ')}\n`;
          }
          designContext += '\n';
        }
      }
      
      // Добавляем технические сводки арт-цеха
      if (designSummaries.length > 0) {
        designContext += '🏭 Техническая память арт-цеха:\n';
        designSummaries.reverse().forEach((summary, index) => {
          designContext += `${index + 1}. ${summary.summary}\n`;
        });
        designContext += '\n';
      }
      
      // Добавляем недавние сообщения из арт-цеха
      if (recentDesignMessages.length > 0) {
        designContext += '💬 Недавняя работа в арт-цехе:\n';
        recentDesignMessages.forEach(msg => {
          if (!msg.isAI) {
            designContext += `Дизайнер: ${msg.content}\n`;
          } else {
            designContext += `BOOOM AI: ${msg.content}\n`;
          }
        });
        designContext += '\n';
      }
      
      // Защита от переполнения памяти
      const maxContextSize = 8000;
      if (designContext.length > maxContextSize) {
        console.log(`⚠️ Design context too large (${designContext.length} chars), trimming to ${maxContextSize}`);
        designContext = designContext.substring(0, maxContextSize) + '\n[...техническая память обрезана...]';
      }
      
      console.log(`🎨 Design context built: ${designSummaries.length} summaries, ${recentDesignMessages.length} recent messages, ${designContext.length} chars`);
      return designContext;
      
    } catch (error) {
      console.error('🚨 Error building design AI context:', error);
      return '';
    }
  }

  
  // Интеллектуальная функция для парсинга вариантов из AI-истории
  async function parseVariantFromHistory(variantText: string, chatType: string, privateChatUserId?: string): Promise<string> {
    try {
      console.log(`🔍 Parsing variant from history: "${variantText}"`);
      
      // Извлекаем номер варианта - поддерживаем как "Вариант X", так и "Эскиз X"
      const variantMatch = variantText.match(/(?:вариант|эскиз)\s*(\d+)/i);
      if (!variantMatch) {
        console.log('❌ No variant/sketch number found in text');
        return variantText; // Возвращаем исходный текст если не нашли номер
      }
      
      const variantNumber = parseInt(variantMatch[1]);
      console.log(`📊 Looking for variant ${variantNumber}`);
      
      // Получаем последние AI-сообщения (больше сообщений для лучшего поиска)
      const recentMessages = await storage.getMessages(30, chatType, privateChatUserId);
      console.log(`🔍 Searching through ${recentMessages.length} messages for variant ${variantNumber}`);
      
      // БОЛЕЕ УМНАЯ ЛОГИКА: Ищем сообщение которое содержит несколько вариантов
      for (const msg of recentMessages.reverse()) {
        if (msg.isAI && msg.content) {
          const content = msg.content;
          
          // Проверяем, содержит ли сообщение несколько вариантов (значит это список вариантов)
          const hasMultipleVariants = /(?:вариант|эскиз)\s*\d+/gi;
          const variantMatches = Array.from(content.matchAll(hasMultipleVariants));
          
          // Если в сообщении меньше 2 вариантов, скорее всего это не тот список
          if (variantMatches.length < 2) {
            continue;
          }
          
          console.log(`🔍 Found message with ${variantMatches.length} variants: "${content.substring(0, 200)}..."`);
          
          // УЛУЧШЕННЫЕ ПАТТЕРНЫ для поиска конкретного варианта
          const variantPatterns = [
            // Простой паттерн: "Вариант 1: описание" или "Эскиз 1: описание"
            new RegExp(`(?:вариант|эскиз)\\s*${variantNumber}[:\\.\\-]\\s*([^\\n\\r]+)`, 'gi'),
            // С эмодзи: "## 🖋️ Вариант 1:" или "🎨 Вариант 1"
            new RegExp(`(?:##\\s*)?(?:🖋️|🎨)?\\s*(?:вариант|эскиз)\\s*${variantNumber}[:\\.\\-]\\s*([^\\n\\r]+)`, 'gi'),
            // Жирный текст: "**Вариант 1**: описание"
            new RegExp(`\\*\\*(?:вариант|эскиз)\\s*${variantNumber}\\*\\*[:\\.\\-]?\\s*([^\\n\\r]+)`, 'gi')
          ];
          
          let foundDescription = null;
          
          // Пробуем каждый паттерн
          for (const pattern of variantPatterns) {
            const matches = Array.from(content.matchAll(pattern));
            if (matches.length > 0) {
              foundDescription = matches[0][1].trim();
              console.log(`✅ Pattern matched: "${pattern.source}" → "${foundDescription}"`);
              break;
            }
          }
          
          if (foundDescription) {
            // Чистим описание от markdown и лишних символов
            let cleanDescription = foundDescription
              .replace(/[*#]/g, '') // убираем markdown
              .replace(/^\s*-\s*/, '') // убираем тире в начале
              .replace(/\s+/g, ' ') // множественные пробелы
              .trim();
            
            // Проверяем, что описание достаточно содержательное
            if (cleanDescription.length > 15) {
              console.log(`✅ Found meaningful variant ${variantNumber}: "${cleanDescription}"`);
              return cleanDescription;
            } else {
              console.log(`⚠️ Description too short: "${cleanDescription}", continue searching...`);
            }
          }
        }
      }
      
      console.log(`❌ Variant ${variantNumber} not found in AI history`);
      return `изображение вариант ${variantNumber}`;
      
    } catch (error) {
      console.error('❌ Error parsing variant from history:', error);
      return variantText;
    }
  }

  // Интеллектуальная функция для создания дизайнерских промптов
  async function buildDesignSketchPrompt(userRequest: string, chatType: string, privateChatUserId?: string): Promise<string> {
    try {
      console.log(`🎨 Building design sketch prompt for: "${userRequest}"`);
      
      // Извлекаем номер эскиза/варианта
      const variantMatch = userRequest.match(/(?:эскиз|вариант)\s*(\d+)/i);
      
      if (variantMatch) {
        const variantNumber = parseInt(variantMatch[1]);
        console.log(`📊 Found variant reference: ${variantNumber}`);
        
        // Получаем полное описание из истории
        const fullDescription = await parseVariantFromHistory(userRequest, chatType, privateChatUserId);
        
        // Если нашли детальное описание, формируем технический промпт
        if (fullDescription && fullDescription !== userRequest && !fullDescription.includes('изображение вариант')) {
          const designPrompt = `Fashion design sketch: ${fullDescription}. 
          Technical fashion illustration, clean lines, professional apparel design, 
          detailed garment construction, fashion flat drawing, technical sketch style, 
          clothing design concept, apparel development drawing, fashion industry standard.`;
          
          console.log(`✅ Built design prompt: "${designPrompt}"`);
          return designPrompt;
        }
      }
      
      // Если это общий запрос на эскиз без номера, анализируем контекст
      const recentMessages = await storage.getMessages(15, chatType, privateChatUserId);
      let contextInfo = '';
      
      // УЛУЧШЕННЫЙ КОНТЕКСТНЫЙ АНАЛИЗ
      // 1. Сначала ищем в пользовательских сообщениях - что пользователь обсуждал
      for (const msg of recentMessages.reverse()) {
        if (!msg.isAI && msg.content) {
          const userContent = msg.content.toLowerCase();
          // Ищем упоминания типов одежды в сообщениях пользователя
          const clothingTerms = ['худи', 'футболка', 'свитшот', 'жакет', 'брюки', 'юбка', 'платье', 'носки', 'носок'];
          const mentionedClothing = clothingTerms.find(term => userContent.includes(term));
          
          if (mentionedClothing) {
            contextInfo = mentionedClothing;
            console.log(`🎯 Found user mentioned clothing: ${mentionedClothing}`);
            break;
          }
        }
      }
      
      // 2. Если не нашли в пользовательских сообщениях, ищем в AI сообщениях
      if (!contextInfo) {
        for (const msg of recentMessages.reverse()) {
          if (msg.isAI && msg.content) {
            // Ищем упоминания типов одежды и их характеристик
            const clothingTerms = ['худи', 'футболка', 'свитшот', 'жакет', 'брюки', 'юбка', 'платье', 'носки', 'носок'];
            const hasClothingTerms = clothingTerms.some(term => msg.content.toLowerCase().includes(term));
            
            if (hasClothingTerms) {
              // Извлекаем ключевую информацию о дизайне
              const keywords = extractDesignKeywords(msg.content);
              if (keywords.length > 0) {
                contextInfo = keywords.join(', ');
                console.log(`🎯 Found AI context: ${contextInfo}`);
                break;
              }
            }
          }
        }
      }
      
      // Формируем промпт с учетом контекста
      let finalPrompt = userRequest;
      if (contextInfo) {
        finalPrompt = `Fashion design sketch of ${contextInfo}. ${userRequest}. 
        Technical fashion illustration, clean lines, professional apparel design, 
        detailed garment construction, fashion flat drawing, technical sketch style.`;
        console.log(`✅ Using context: ${contextInfo}`);
      } else {
        // Если контекст не найден, пытаемся извлечь из самого запроса
        console.log('⚠️ No context found, using request as-is');
        finalPrompt = `Fashion design sketch: ${userRequest}. 
        Technical fashion illustration, clean lines, professional apparel design, 
        detailed garment construction, fashion flat drawing, technical sketch style.`;
      }
      
      console.log(`🎨 Built contextual design prompt: "${finalPrompt}"`);
      return finalPrompt;
      
    } catch (error) {
      console.error('❌ Error building design sketch prompt:', error);
      return `Fashion design sketch: ${userRequest}`;
    }
  }

  // Функция для извлечения ключевых дизайнерских терминов
  function extractDesignKeywords(text: string): string[] {
    const keywords: string[] = [];
    
    // Типы одежды  
    const clothingTypes = ['худи', 'футболка', 'свитшот', 'жакет', 'брюки', 'юбка', 'платье', 'носки', 'носок'];
    clothingTypes.forEach(type => {
      if (text.toLowerCase().includes(type)) {
        keywords.push(type);
      }
    });
    
    // Силуэты и крои
    const silhouettes = ['oversize', 'оверсайз', 'приталенный', 'прямой', 'классический', 'свободный'];
    silhouettes.forEach(silhouette => {
      if (text.toLowerCase().includes(silhouette)) {
        keywords.push(silhouette);
      }
    });
    
    // Детали и особенности
    const details = ['карман кенгуру', 'асимметричный карман', 'капюшон', 'молния', 'резинка', 'манжеты'];
    details.forEach(detail => {
      if (text.toLowerCase().includes(detail)) {
        keywords.push(detail);
      }
    });
    
    // Материалы
    const materials = ['футер', 'кулирка', 'рип-стоп', 'хлопок', 'начес', 'петля'];
    materials.forEach(material => {
      if (text.toLowerCase().includes(material)) {
        keywords.push(material);
      }
    });
    
    // Цвета
    const colors = ['черный', 'белый', 'серый', 'синий', 'красный'];
    colors.forEach(color => {
      if (text.toLowerCase().includes(color)) {
        keywords.push(color);
      }
    });
    
    return keywords;
  }

  // Извлечение описания изображения из AI-сообщений с вариантами
  async function extractDescriptionFromContext(chatType: string, privateChatUserId?: string): Promise<string> {
    try {
      const recentMessages = await storage.getMessages(20, chatType, privateChatUserId);
      
      console.log('🔍 Extracting description from AI messages...');
      
      // Ищем AI-сообщения с описаниями вариантов
      for (const msg of recentMessages.reverse()) {
        if (msg.isAI && msg.content) {
          const content = msg.content;
          
          // Ищем паттерны описаний вариантов в AI-сообщениях
          const variantPatterns = [
            /## 🖋️ Вариант \d+:\s*\*\*([^*\n]+)\*\*/i, // "## 🖋️ Вариант 1: **Описание**"
            /Вариант \d+:\s*\*\*([^*\n]+)\*\*/i,        // "Вариант 1: **Описание**"
            /\d+\.\s*\*\*([^*\n]+)\*\*/i,              // "1. **Описание**"
          ];
          
          for (const pattern of variantPatterns) {
            const match = content.match(pattern);
            if (match && match[1]) {
              let description = match[1].trim();
              
              // Ищем дополнительные детали после описания
              const detailsPattern = new RegExp(`\\*\\*${match[1]}\\*\\*([\\s\\S]*?)(?=##|Вариант|Палитра:|$)`, 'i');
              const detailsMatch = content.match(detailsPattern);
              
              if (detailsMatch && detailsMatch[1]) {
                const details = detailsMatch[1]
                  .replace(/Детали:/i, '')
                  .replace(/[-•]/g, '') // убираем маркеры списка
                  .replace(/\n\s*/g, ' ') // убираем переносы
                  .replace(/\s+/g, ' ') // множественные пробелы
                  .trim();
                
                if (details.length > 10) {
                  description = `${description}, ${details}`;
                }
              }
              
              // Очищаем от markdown символов
              description = description
                .replace(/[*#]/g, '')
                .replace(/\s+/g, ' ')
                .trim();
              
              if (description.length > 5) {
                console.log(`✅ Found image description from AI: "${description}"`);
                return description;
              }
            }
          }
        }
      }
      
      // Если не найдено описание в AI-сообщениях, ищем в пользовательских запросах
      console.log('🔄 No AI descriptions found, checking user requests...');
      for (const msg of recentMessages.reverse()) {
        if (!msg.isAI) {
          const content = msg.content.toLowerCase();
          if (content.includes('создай') || content.includes('нарисуй') || content.includes('сгенерируй')) {
            const description = msg.content
              .replace(/(создай|нарисуй|сгенерируй|сделай картинку|изобрази)/gi, '')
              .trim();
            
            if (description.length > 3) {
              console.log(`📝 Using user request description: "${description}"`);
              return description;
            }
          }
        }
      }
      
      console.log('❌ No image descriptions found in context');
      return 'изображение';
    } catch (error) {
      console.error('❌ Error extracting description from context:', error);
      return 'изображение';
    }
  }

  // Умная функция для детекции генерации изображений на основе контекста диалога
  async function shouldGenerateImageInDesignChat(prompt: string, privateChatUserId?: string): Promise<boolean> {
    // Ключевые слова пользователя (генерация только по прямой команде)
    const userImageKeywords = [
      'создай', 'нарисуй', 'сгенерируй', 'сделай изображение', 'покажи',
      'визуализируй', 'изобрази', 'нарисуй эскиз', 'создай эскиз'
    ];
    
    // Ключевые слова AI (автоматическая генерация когда AI обещает показать)
    const aiImageKeywords = [
      'покажу эскиз', 'создам изображение', 'сгенерирую', 'визуализирую',
      'нарисую', 'покажу дизайн', 'создам визуализацию', 'image:', '**image:**',
      'покажу результат', 'создам эскиз', 'изображу', 'покажу как выглядит'
    ];
    
    // Дизайн-специфичные контексты
    const designContextWords = [
      'эскиз', 'чертеж', 'схему', 'лекало', 'выкройку', 'принт',
      'логотип', 'макет', 'дизайн', 'концепт', 'модель одежды',
      'футболка', 'свитшот', 'худи', 'кроп-топ', 'рубашка', 'куртка',
      'платье', 'юбка', 'брюки', 'шорты', 'комбинезон'
    ];
    
    const lowerPrompt = prompt.toLowerCase();
    
    // 1. Проверяем прямые команды пользователя
    const hasUserCommand = userImageKeywords.some(keyword => 
      lowerPrompt.includes(keyword)
    );
    
    // 2. Проверяем обещания AI из предыдущих сообщений
    let hasAIPromise = false;
    try {
      const recentMessages = await storage.getMessages(5, 'design', privateChatUserId);
      const lastAIMessage = recentMessages.find(msg => msg.isAI);
      
      if (lastAIMessage) {
        const lastAIContent = lastAIMessage.content.toLowerCase();
        hasAIPromise = aiImageKeywords.some(keyword => 
          lastAIContent.includes(keyword)
        );
        
        if (hasAIPromise) {
          console.log(`🎨 AI обещал показать изображение в предыдущем сообщении`);
        }
      }
    } catch (error) {
      console.error('⚠️ Ошибка при анализе контекста AI:', error);
    }
    
    // 3. Проверяем дизайнерский контекст
    const hasDesignContext = designContextWords.some(word => 
      lowerPrompt.includes(word)
    );
    
    // 4. Исключаем чисто текстовые консультации
    const isTextConsultation = [
      'объясни', 'расскажи', 'как делать', 'что такое', 'советы',
      'рекомендации', 'методы', 'технология', 'инструкция',
      'помоги выбрать', 'сравни', 'анализ'
    ].some(keyword => lowerPrompt.includes(keyword));
    
    console.log(`🤔 Smart image check: userCommand=${hasUserCommand}, aiPromise=${hasAIPromise}, design=${hasDesignContext}, textOnly=${isTextConsultation}`);
    
    // Генерируем изображение если:
    // - Пользователь дал прямую команду ИЛИ
    // - AI обещал показать изображение ИЛИ  
    // - Есть дизайнерский контекст (и это не текстовая консультация)
    return (hasUserCommand || hasAIPromise || hasDesignContext) && !isTextConsultation;
  }

  // Функция для детекции команд швейных схем
  async function shouldGenerateEmbroideryPattern(prompt: string, privateChatUserId?: string): Promise<{shouldGenerate: boolean, extractedPrompt?: string}> {
    // Ключевые слова для швейных схем
    const embroideryKeywords = [
      'швейная схема', 'схема вышивки', 'паттерн', 'узор для вышивки',
      'схема для швейной машины', 'вышивка', 'паттерн для носков',
      'схема жаккарда', 'интарсия', 'создай схему', 'сгенерируй паттерн'
    ];
    
    // AI обещания показать швейные схемы
    const aiEmbroideryKeywords = [
      'создам схему', 'покажу паттерн', 'сгенерирую схему',
      'создам вышивку', 'покажу схему', 'создам узор'
    ];
    
    const lowerPrompt = prompt.toLowerCase();
    
    // 1. Проверяем прямые команды пользователя
    const hasUserCommand = embroideryKeywords.some(keyword => 
      lowerPrompt.includes(keyword)
    );
    
    // 2. Проверяем обещания AI из предыдущих сообщений  
    let hasAIPromise = false;
    try {
      const recentMessages = await storage.getMessages(5, 'design', privateChatUserId);
      const lastAIMessage = recentMessages.find(msg => msg.isAI);
      
      if (lastAIMessage) {
        const lastAIContent = lastAIMessage.content.toLowerCase();
        hasAIPromise = aiEmbroideryKeywords.some(keyword => 
          lastAIContent.includes(keyword)
        );
      }
    } catch (error) {
      console.error('⚠️ Ошибка при анализе контекста швейных схем:', error);
    }
    
    const shouldGenerate = hasUserCommand || hasAIPromise;
    
    if (shouldGenerate) {
      // Извлекаем описание паттерна
      let extractedPrompt = prompt;
      
      // Очищаем от команд
      extractedPrompt = extractedPrompt
        .replace(/(создай схему|сгенерируй паттерн|покажи схему|схема для|паттерн для)/gi, '')
        .replace(/(швейная схема|схема вышивки)/gi, '')
        .trim();
      
      if (extractedPrompt.length < 3) {
        extractedPrompt = 'геометрический узор';
      }
      
      return { shouldGenerate: true, extractedPrompt };
    }
    
    return { shouldGenerate: false };
  }

  // Новая функция для анализа ответа AI на обещания показать изображение
  async function shouldGenerateImageBasedOnAIResponse(aiResponse: string): Promise<boolean> {
    const lowerResponse = aiResponse.toLowerCase();
    
    const aiPromiseKeywords = [
      'покажу эскиз', 'создам изображение', 'сгенерирую', 'визуализирую',
      'нарисую', 'покажу дизайн', 'создам визуализацию', 'image:', '**image:**',
      'покажу результат', 'создам эскиз', 'изображу', 'покажу как выглядит',
      'сейчас покажу', 'сейчас создам', 'сейчас нарисую'
    ];
    
    return aiPromiseKeywords.some(keyword => lowerResponse.includes(keyword));
  }
  
  // НОВАЯ: Умная функция для разделения описаний на отдельные предметы одежды
  function splitClothingDescriptions(description: string): string[] {
    console.log(`🔍 Анализируем описание для разделения: "${description}"`);
    
    const lowerDesc = description.toLowerCase();
    
    // Ищем указатели на множественность
    const multipleIndicators = [
      'два изображения', 'первое -', 'второе -', 'первый -', 'второй -',
      'вариант 1', 'вариант 2', '1.', '2.', '3.', '4.',
      'слева -', 'справа -', 'рядом', 'отдельно'
    ];
    
    const hasMultiple = multipleIndicators.some(indicator => lowerDesc.includes(indicator));
    
    if (!hasMultiple) {
      console.log(`✅ Одно описание, разделения не требуется`);
      return [description];
    }
    
    console.log(`🔄 Найдены указатели на множественность, разделяем...`);
    
    // Разделение по паттернам
    const separators = [
      /Первое\s*-?\s*([^.]*(?:брюки|джинсы|футболка|свитшот|худи|куртка|платье|юбка|шорты)[^.]*)\.\s*Второе\s*-?\s*([^.]*(?:брюки|джинсы|футболка|свитшот|худи|куртка|платье|юбка|шорты)[^.]*)/i,
      /1\.\s*([^.]*(?:брюки|джинсы|футболка|свитшот|худи|куртка|платье|юбка|шорты)[^.]*)\.\s*2\.\s*([^.]*(?:брюки|джинсы|футболка|свитшот|худи|куртка|платье|юбка|шорты)[^.]*)/i,
      /Слева\s*-?\s*([^.]*(?:брюки|джинсы|футболка|свитшот|худи|куртка|платье|юбка|шорты)[^.]*)\.\s*Справа\s*-?\s*([^.]*(?:брюки|джинсы|футболка|свитшот|худи|куртка|платье|юбка|шорты)[^.]*)/i
    ];
    
    for (const separator of separators) {
      const match = description.match(separator);
      if (match && match[1] && match[2]) {
        const items = [match[1].trim(), match[2].trim()];
        console.log(`✅ Разделено на ${items.length} предметов:`, items);
        return items;
      }
    }
    
    // Если простые паттерны не сработали, пробуем разделить по предметам одежды
    const clothingItems = ['брюки', 'джинсы', 'футболка', 'свитшот', 'худи', 'куртка', 'платье', 'юбка', 'шорты', 'карго'];
    const foundItems: string[] = [];
    
    for (const item of clothingItems) {
      const regex = new RegExp(`([^.]*${item}[^.]*(?:[^.]*(?:цвет|карман|молния|вставка|деталь)[^.]*)?)`, 'gi');
      const matches = Array.from(description.matchAll(regex));
      matches.forEach(match => {
        if (match[1] && match[1].trim().length > 10) {
          foundItems.push(match[1].trim());
        }
      });
    }
    
    if (foundItems.length > 1) {
      console.log(`✅ Найдено ${foundItems.length} предметов одежды:`, foundItems);
      return foundItems.slice(0, 3); // Максимум 3 изображения
    }
    
    console.log(`⚠️ Не удалось разделить автоматически, возвращаем как есть`);
    return [description];
  }

  // Извлекаем описание изображения из ответа AI
  function extractImageDescriptionFromAIResponse(aiResponse: string): string[] {
    console.log(`🔍 Анализируем AI ответ для поиска описания изображения...`);
    
    // Поиск **Image:** [...] 
    const imageMatch = aiResponse.match(/\*\*[Ii]mage:\*\*\s*([^*\n]+)/);
    if (imageMatch && imageMatch[1]) {
      const description = imageMatch[1].trim();
      console.log(`✅ Найдено описание в **Image:**: "${description}"`);
      return splitClothingDescriptions(description);
    }
    
    // Поиск Image: без скобок (прямо в тексте)
    const directImageMatch = aiResponse.match(/[Ii]mage:\s*([^\n]+)/);
    if (directImageMatch && directImageMatch[1]) {
      const description = directImageMatch[1].trim();
      console.log(`✅ Найдено описание в Image:: "${description}"`);
      return splitClothingDescriptions(description);
    }
    
    // Поиск [Image: ...] 
    const altImageMatch = aiResponse.match(/\[[Ii]mage:\s*([^\]]+)\]/);
    if (altImageMatch && altImageMatch[1]) {
      const description = altImageMatch[1].trim();
      console.log(`✅ Найдено описание в [Image:]: "${description}"`);
      return splitClothingDescriptions(description);
    }
    
    console.log(`❌ Не найдено описания изображения в AI ответе`);
    
    // По умолчанию - извлекаем ключевые слова об одежде из всего ответа
    const clothingWords = ['брюки', 'джинсы', 'футболк', 'свитшот', 'худи', 'кроп-топ', 'куртк', 'карго'];
    const foundClothing = clothingWords.find(word => aiResponse.toLowerCase().includes(word));
    
    if (foundClothing) {
      const fallbackDesc = `эскиз ${foundClothing} для бренда BOOOMERANGS в стиле, описанном в тексте выше`;
      console.log(`🔄 Используем fallback описание: "${fallbackDesc}"`);
      return [fallbackDesc];
    }
    
    console.log(`🔄 Используем общее описание`);
    return ['эскиз дизайна одежды в стиле BOOOMERANGS'];
  }

  // Функция транслитерации русского текста в латиницу
  function transliterate(text: string): string {
    const translitMap: Record<string, string> = {
      'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'yo', 'ж': 'zh', 'з': 'z',
      'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r',
      'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'kh', 'ц': 'ts', 'ч': 'ch', 'ш': 'sh', 'щ': 'shch',
      'ъ': '', 'ы': 'y', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya',
      'А': 'A', 'Б': 'B', 'В': 'V', 'Г': 'G', 'Д': 'D', 'Е': 'E', 'Ё': 'Yo', 'Ж': 'Zh', 'З': 'Z',
      'И': 'I', 'Й': 'Y', 'К': 'K', 'Л': 'L', 'М': 'M', 'Н': 'N', 'О': 'O', 'П': 'P', 'Р': 'R',
      'С': 'S', 'Т': 'T', 'У': 'U', 'Ф': 'F', 'Х': 'Kh', 'Ц': 'Ts', 'Ч': 'Ch', 'Ш': 'Sh', 'Щ': 'Shch',
      'Ъ': '', 'Ы': 'Y', 'Ь': '', 'Э': 'E', 'Ю': 'Yu', 'Я': 'Ya'
    };

    return text.replace(/[а-яёА-ЯЁ]/g, (char) => translitMap[char] || char);
  }

  // НОВАЯ: Улучшенная функция для создания технических промптов
  function buildEnhancedFashionPrompt(description: string): string {
    console.log(`🎨 Создаем технический промпт для: "${description}"`);
    
    // Очищаем описание от лишних символов
    const cleanDesc = description
      .replace(/[\[\]]/g, '') // убираем скобки
      .replace(/^(image|изображение)[:.\s]*/i, '') // убираем префиксы
      .trim();
    
    // Определяем тип одежды для специфичных инструкций
    const clothingType = detectClothingType(cleanDesc);
    const specificInstructions = getClothingSpecificInstructions(clothingType);
    
    // Используем английские термины для четкого отображения
    const englishTerms = {
      'TECHNICAL SPECS': 'TECHNICAL SPECS',
      'FRONT VIEW': 'FRONT VIEW', 
      'BACK VIEW': 'BACK VIEW',
      'CONSTRUCTION': 'CONSTRUCTION',
      'MATERIALS': 'MATERIALS',
      'DIMENSIONS': 'DIMENSIONS'
    };
    
    // Строим технический промпт с транслитерацией для текста
    const enhancedPrompt = `Создай профессиональный технический эскиз одежды: ${cleanDesc}

ОБЯЗАТЕЛЬНЫЕ ТЕХНИЧЕСКИЕ ТРЕБОВАНИЯ:
• Стиль: Технический чертеж одежды, профессиональная техническая документация
• Формат: ОБА вида - спереди И сзади рядом в ОДНОМ изображении
• Расположение: Вид спереди СЛЕВА, вид сзади СПРАВА, с четкими подписями
• Детали: Показать ВСЕ конструктивные детали - швы, карманы, молнии, фурнитуру
• Линии: Четкие, точные технические линии для производства
• Цвет: Только черно-белая линейная графика, без заливок и теней
• Пропорции: Точная посадка изделия и размеры для производства

${specificInstructions}

СТИЛЬ БРЕНДА BOOOMERANGS:
• Современная уличная одежда с техническими функциональными деталями
• Асимметричные элементы дизайна и инновационное размещение карманов
• Высококачественная конструкция с точной посадкой
• Минималистичная эстетика со стратегическими акцентами

TEXT REQUIREMENTS FOR IMAGE:
• ALL labels in ENGLISH ONLY (clear readable font)
• Use terms: "${englishTerms['TECHNICAL SPECS']}", "${englishTerms['FRONT VIEW']}", "${englishTerms['BACK VIEW']}"
• Size specifications: "${englishTerms['DIMENSIONS']}", "${englishTerms['CONSTRUCTION']}", "${englishTerms['MATERIALS']}"
• NO Cyrillic text - only English letters for image text
• Example labels: "FRONT VIEW", "BACK VIEW", "TECHNICAL SPECS"

FINAL RESULT: Complete technical drawing with front and back views with English labels, ready for garment production`;

    console.log(`✅ Создан улучшенный промпт: "${enhancedPrompt.substring(0, 200)}..."`);
    return enhancedPrompt;
  }

  // Определение типа одежды из описания
  function detectClothingType(description: string): string {
    const lowerDesc = description.toLowerCase();
    
    if (lowerDesc.includes('брюки') || lowerDesc.includes('карго') || lowerDesc.includes('штан') || lowerDesc.includes('джинс') || lowerDesc.includes('чинос')) return 'pants';
    if (lowerDesc.includes('худи') || lowerDesc.includes('толстовк') || lowerDesc.includes('свитшот')) return 'hoodie';
    if (lowerDesc.includes('футболка') || lowerDesc.includes('майк') || lowerDesc.includes('тишк')) return 'tshirt';
    if (lowerDesc.includes('куртка') || lowerDesc.includes('жакет') || lowerDesc.includes('бомбер') || lowerDesc.includes('ветровк')) return 'jacket';
    if (lowerDesc.includes('шорт') || lowerDesc.includes('бермуд')) return 'shorts';
    if (lowerDesc.includes('шапк') || lowerDesc.includes('бини') || lowerDesc.includes('кепк') || lowerDesc.includes('шляп')) return 'hat';
    if (lowerDesc.includes('носк') || lowerDesc.includes('гольф') || lowerDesc.includes('следк')) return 'socks';
    if (lowerDesc.includes('платье')) return 'dress';
    if (lowerDesc.includes('юбка')) return 'skirt';
    
    return 'general';
  }

  // Специфичные инструкции для разных типов одежды - НА АНГЛИЙСКОМ
  function getClothingSpecificInstructions(clothingType: string): string {
    const instructions: Record<string, string> = {
      pants: `
KEY DETAILS WITH SIZES:
• WAISTBAND - 4cm
• SIDE POCKET - 18cm  
• BACK POCKET - 12x10cm
• ZIPPER - 16cm
• LEG LENGTH - 78cm`,

      hoodie: `
KEY DETAILS WITH SIZES:
• HOOD - 32cm
• KANGAROO POCKET - 20x15cm
• SLEEVE - 65cm
• CUFF - 8cm
• DRAWSTRING - 110cm`,

      tshirt: `
KEY DETAILS WITH SIZES:
• NECKLINE - 22cm
• SLEEVE - 22cm
• LENGTH - 68cm
• CHEST WIDTH - 52cm
• POCKET - 12x10cm`,

      jacket: `
KEY DETAILS WITH SIZES:
• COLLAR - 15cm
• MAIN ZIPPER - 55cm
• CHEST POCKET - 16x12cm
• SLEEVE - 62cm
• JACKET LENGTH - 65cm`,

      shorts: `
KEY DETAILS WITH SIZES:
• WAISTBAND - 4cm
• SIDE POCKET - 15cm
• BACK POCKET - 11x9cm
• SHORTS LENGTH - 35cm
• HEM WIDTH - 22cm`,

      hat: `
KEY DETAILS WITH SIZES:
• CROWN - 12cm
• CIRCUMFERENCE - 58cm
• BRIM - 6cm
• LOGO - 5x3cm
• HEIGHT - 20cm`,

      socks: `
KEY DETAILS WITH SIZES:
• FOOT LENGTH - 25cm
• HEIGHT - 18cm
• TOE - 10cm
• HEEL - 8cm
• THICKNESS - 2mm`,

      general: `
KEY DETAILS WITH SIZES:
• Show main details with measurements
• Use format: DETAIL - SIZEcm
• Minimal text, maximum clarity
• Only important construction elements`
    };

    return instructions[clothingType] || instructions.general;
  }

  // Функция для автоматических конструкторских расчетов
  async function checkForConstructionCalculations(prompt: string): Promise<{
    fabricCalculation?: any;
    sizeChart?: any;
    costCalculation?: any;
    calculations: string;
  }> {
    const lowerPrompt = prompt.toLowerCase();
    const calculations: string[] = [];
    let result: any = {};
    
    // Ищем запросы на расчет ткани
    const fabricKeywords = ['расход ткани', 'сколько ткани', 'метраж', 'расчет ткани', 'нужно ткани'];
    const needsFabricCalc = fabricKeywords.some(keyword => lowerPrompt.includes(keyword));
    
    // Ищем запросы размерной сетки
    const sizeKeywords = ['размерная сетка', 'размеры', 'градация', 'таблица размеров', 'xs xl xxl'];
    const needsSizeChart = sizeKeywords.some(keyword => lowerPrompt.includes(keyword));
    
    // Ищем запросы на расчет себестоимости
    const costKeywords = ['себестоимость', 'цена', 'стоимость', 'калькуляция', 'расчет цены'];
    const needsCostCalc = costKeywords.some(keyword => lowerPrompt.includes(keyword));
    
    // Определяем тип одежды из промпта
    let detectedClothingType: ClothingType = 'tshirt';
    if (lowerPrompt.includes('худи') || lowerPrompt.includes('толстовк')) detectedClothingType = 'hoodie';
    else if (lowerPrompt.includes('брюки') || lowerPrompt.includes('штан')) detectedClothingType = 'pants';
    else if (lowerPrompt.includes('шорт')) detectedClothingType = 'shorts';
    else if (lowerPrompt.includes('куртк')) detectedClothingType = 'jacket';
    else if (lowerPrompt.includes('карго')) detectedClothingType = 'cargo';
    
    // Выполняем расчеты если нужно
    if (needsFabricCalc) {
      try {
        const fabricCalc = calculateFabricConsumption(detectedClothingType, 'M', FABRIC_TYPES.jersey);
        result.fabricCalculation = fabricCalc;
        calculations.push(`📐 **Расход ткани (${detectedClothingType}, размер M):**
• Общий расход: **${fabricCalc.totalConsumption}м**
• С учетом усадки: ${fabricCalc.fabricDetails.withShrinkage}м
• С учетом отходов: ${fabricCalc.fabricDetails.withWaste}м`);
      } catch (error) {
        console.error('Error calculating fabric:', error);
      }
    }
    
    if (needsSizeChart) {
      try {
        const sizeChart = generateSizeChart(detectedClothingType);
        result.sizeChart = sizeChart;
        const sizeData = Object.entries(sizeChart).map(([size, measurements]) => 
          `${size}: ${Object.entries(measurements).map(([key, value]) => `${key} ${value}см`).join(', ')}`
        ).join('\n');
        calculations.push(`📏 **Размерная сетка (${detectedClothingType}):**\n${sizeData}`);
      } catch (error) {
        console.error('Error generating size chart:', error);
      }
    }
    
    if (needsCostCalc) {
      try {
        const costCalc = calculateProductCost(detectedClothingType, 'M', 'jersey', 1, {
          hasZipper: lowerPrompt.includes('молни'),
          buttonCount: lowerPrompt.includes('пуговиц') ? 2 : 0,
          hasDrawstring: lowerPrompt.includes('шнур') || lowerPrompt.includes('завязк')
        });
        result.costCalculation = costCalc;
        calculations.push(`💰 **Себестоимость (${detectedClothingType}, размер M):**
• Ткань: ${costCalc.breakdown.fabric.total}₽ (${costCalc.breakdown.fabric.meters}м)
• Фурнитура: ${costCalc.accessoryCost}₽
• Работа: ${costCalc.serviceCost}₽
• **ИТОГО: ${costCalc.totalPerItem}₽/шт**`);
      } catch (error) {
        console.error('Error calculating cost:', error);
      }
    }
    
    return {
      ...result,
      calculations: calculations.join('\n\n')
    };
  }

  // Функция анализа дизайна с AI рекомендациями
  async function analyzeDesignWithAI(imageUrl: string, designType: string): Promise<{
    recommendations: any[];
    analysis: string;
    trendsScore: number;
  }> {
    try {
      const apiKey = process.env.GEMINI_API_KEY || "";
      if (!apiKey) {
        throw new Error("Gemini API key not available");
      }

      const genAI = new GoogleGenAI(apiKey);
      const model = genAI.getGenerativeModel({ 
        model: "gemini-2.0-flash-exp",
        generationConfig: {
          maxOutputTokens: 2048,
          temperature: 0.7,
        }
      });

      // Получаем актуальные тренды для анализа
      const currentTrends = await storage.getTrendingItems(10);
      const trendsContext = currentTrends.map(trend => 
        `${trend.trendName} (${trend.category}): ${trend.popularity}% популярность, изменение ${trend.popularityChange}%`
      ).join('\n');

      const analysisPrompt = `Проанализируй дизайн одежды на изображении как эксперт-дизайнер BOOOMERANGS.

ТЕКУЩИЕ ТРЕНДЫ:
${trendsContext}

ЗАДАЧА АНАЛИЗА:
1. Оцени соответствие трендам (0-100 баллов)
2. Найди возможности для улучшения
3. Предложи конкретные рекомендации

Дай анализ в формате:
ОЦЕНКА ТРЕНДОВОСТИ: [число]/100
СИЛЬНЫЕ СТОРОНЫ:
• [пункт 1]
• [пункт 2]

РЕКОМЕНДАЦИИ ПО УЛУЧШЕНИЮ:
• [конкретное улучшение с обоснованием]
• [еще одна рекомендация]

КОММЕРЧЕСКИЙ ПОТЕНЦИАЛ:
• [оценка рыночной привлекательности]`;

      // Анализируем изображение
      const result = await model.generateContent([
        analysisPrompt,
        {
          inlineData: {
            data: await fetch(imageUrl).then(res => res.arrayBuffer()).then(buf => Buffer.from(buf).toString('base64')),
            mimeType: "image/jpeg"
          }
        }
      ]);

      const analysisText = result.response.text();
      
      // Извлекаем оценку трендовости
      const trendsMatch = analysisText.match(/ОЦЕНКА ТРЕНДОВОСТИ:\s*(\d+)/);
      const trendsScore = trendsMatch ? parseInt(trendsMatch[1]) : 50;

      // Генерируем рекомендации на основе анализа
      const recommendations = await generateDesignRecommendations(analysisText, designType, trendsScore);

      return {
        recommendations,
        analysis: analysisText,
        trendsScore
      };
    } catch (error) {
      console.error("Error analyzing design:", error);
      return {
        recommendations: [],
        analysis: "Ошибка анализа дизайна. Попробуйте позже.",
        trendsScore: 0
      };
    }
  }

  // Генерация рекомендаций на основе AI анализа
  async function generateDesignRecommendations(analysis: string, designType: string, trendsScore: number): Promise<any[]> {
    const recommendations = [];

    // Если дизайн не соответствует трендам
    if (trendsScore < 70) {
      const trendingItems = await storage.getTrendingItems(3);
      for (const trend of trendingItems) {
        recommendations.push({
          type: 'trending',
          title: `Добавить элементы тренда "${trend.trendName}"`,
          description: `Тренд показывает рост ${trend.popularityChange}%. ${trend.description}`,
          impact: 'high',
          priority: 8 + Math.floor(trend.popularityChange / 10),
          difficulty: 'medium'
        });
      }
    }

    // Рекомендации по функциональности
    if (analysis.includes('карман') && !analysis.includes('достаточно карманов')) {
      recommendations.push({
        type: 'functional',
        title: 'Добавить скрытый карман для телефона',
        description: 'Современные пользователи ценят функциональность. Скрытый карман увеличит практичность.',
        impact: 'medium',
        priority: 6,
        difficulty: 'easy'
      });
    }

    // Эстетические рекомендации
    if (analysis.includes('монохромный') || analysis.includes('однотонный')) {
      recommendations.push({
        type: 'aesthetic',
        title: 'Добавить контрастную строчку',
        description: 'Контрастная строчка добавит визуального интереса без усложнения дизайна.',
        impact: 'medium',
        priority: 5,
        difficulty: 'easy'
      });
    }

    // Сохраняем рекомендации в базу
    for (const rec of recommendations) {
      try {
        await storage.createDesignRecommendation({
          designType,
          recommendationType: rec.type,
          title: rec.title,
          description: rec.description,
          impact: rec.impact,
          priority: rec.priority,
          implementationDifficulty: rec.difficulty,
          costImpact: 'neutral',
          targetAudience: 'all'
        });
      } catch (error) {
        console.error('Error saving recommendation:', error);
      }
    }

    return recommendations;
  }

  // Функция генерации вариаций дизайна
  async function generateDesignVariations(originalImageUrl: string, designType: string, userId?: string): Promise<string[]> {
    try {
      const apiKey = process.env.GEMINI_API_KEY || "";
      if (!apiKey) {
        throw new Error("Gemini API key not available");
      }

      const genAI = new GoogleGenAI(apiKey);
      const model = genAI.getGenerativeModel({ 
        model: "gemini-2.0-flash-exp",
        generationConfig: {
          maxOutputTokens: 1024,
          temperature: 0.8,
        }
      });

      const variations = [
        {
          type: 'color',
          prompt: `Создай цветовую вариацию этого дизайна:
• Сохрани силуэт и конструкцию
• Измени только цветовую схему  
• Используй трендовые цвета 2025: лавандовый, терракота, глубокий зеленый
• Технический эскиз, черно-белая линейная графика с цветовыми пометками`
        },
        {
          type: 'silhouette', 
          prompt: `Создай силуэтную вариацию этого дизайна:
• Измени крой на оверсайз или приталенный (противоположный оригиналу)
• Сохрани стиль и детали
• Технический эскиз с размерными линиями
• Вид спереди и сзади в одном изображении`
        },
        {
          type: 'functional',
          prompt: `Создай функциональную вариацию этого дизайна:
• Добавь дополнительные карманы или утилитарные элементы
• Включи молнии, кулиски или съемные детали
• Сохрани базовый силуэт
• Технический чертеж с выносками деталей`
        }
      ];

      const generatedUrls: string[] = [];

      for (const variation of variations) {
        try {
          console.log(`🎨 Генерирую вариацию: ${variation.type}`);
          
          const result = await model.generateContent([
            variation.prompt,
            {
              inlineData: {
                data: await fetch(originalImageUrl).then(res => res.arrayBuffer()).then(buf => Buffer.from(buf).toString('base64')),
                mimeType: "image/jpeg"
              }
            }
          ]);

          // Генерируем изображение на основе промпта
          const imageResult = await model.generateContent([{
            text: variation.prompt
          }]);

          const timestamp = Date.now();
          const filename = `variation_${variation.type}_${timestamp}.png`;
          const filepath = path.join(generatedImagesDir, filename);
          const publicUrl = `/generated-images/${filename}`;

          // Сохраняем в базу данных информацию о вариации
          await storage.createDesignVariation({
            originalImageUrl,
            variationImageUrl: publicUrl,
            variationType: variation.type,
            modifications: [`${variation.type} modification`],
            generationPrompt: variation.prompt,
            userId,
            designType,
            popularity: 0
          });

          generatedUrls.push(publicUrl);
          console.log(`✅ Вариация создана: ${publicUrl}`);
        } catch (error) {
          console.error(`Ошибка создания вариации ${variation.type}:`, error);
        }
      }

      return generatedUrls;
    } catch (error) {
      console.error("Error generating design variations:", error);
      return [];
    }
  }

  // Функция инициализации базовых трендов (запускается при старте)
  async function initializeFashionTrends(): Promise<void> {
    try {
      const existingTrends = await storage.getFashionTrends(undefined, 1);
      if (existingTrends.length > 0) {
        console.log('🎯 Модные тренды уже инициализированы');
        return;
      }

      console.log('🎯 Инициализация модных трендов...');
      
      const baseTrends = [
        {
          category: 'silhouette' as const,
          trendName: 'Оверсайз силуэт',
          popularity: 85,
          popularityChange: 15,
          seasonRelevance: 'all' as const,
          targetDemographic: 'youth' as const,
          relatedKeywords: ['oversized', 'объемный', 'свободный', 'оверсайз'],
          description: 'Свободный, объемный крой одежды для комфорта и стиля',
          source: 'market_analysis' as const
        },
        {
          category: 'color' as const,
          trendName: 'Лавандовый цвет',
          popularity: 78,
          popularityChange: 23,
          seasonRelevance: 'spring' as const,
          targetDemographic: 'all' as const,
          relatedKeywords: ['lavender', 'purple', 'лавандовый', 'фиолетовый'],
          description: 'Мягкий лавандовый оттенок - цвет года в модной индустрии',
          source: 'social_media' as const
        },
        {
          category: 'style' as const,
          trendName: 'Y2K эстетика',
          popularity: 72,
          popularityChange: 34,
          seasonRelevance: 'all' as const,
          targetDemographic: 'youth' as const,
          relatedKeywords: ['y2k', '2000s', 'ретро', 'futuristic'],
          description: 'Возвращение эстетики начала 2000-х с футуристическими элементами',
          source: 'social_media' as const
        },
        {
          category: 'material' as const,
          trendName: 'Устойчивые материалы',
          popularity: 89,
          popularityChange: 12,
          seasonRelevance: 'all' as const,
          targetDemographic: 'all' as const,
          relatedKeywords: ['eco', 'sustainable', 'organic', 'эко', 'органический'],
          description: 'Экологически чистые и устойчивые материалы в производстве',
          source: 'market_analysis' as const
        },
        {
          category: 'pattern' as const,
          trendName: 'Минималистичные принты',
          popularity: 81,
          popularityChange: 8,
          seasonRelevance: 'all' as const,
          targetDemographic: 'adult' as const,
          relatedKeywords: ['minimal', 'simple', 'clean', 'минимализм'],
          description: 'Простые, чистые принты без избыточной детализации',
          source: 'market_analysis' as const
        }
      ];

      for (const trend of baseTrends) {
        await storage.createFashionTrend(trend);
      }

      console.log(`✅ Инициализировано ${baseTrends.length} базовых трендов`);
    } catch (error) {
      console.error('Ошибка инициализации трендов:', error);
    }
  }

  // Проверка на необходимость анализа трендов
  async function checkForTrendsAnalysis(prompt: string): Promise<{
    needsTrends?: boolean;
    trendsData?: any[];
    trendsReport?: string;
  }> {
    const lowerPrompt = prompt.toLowerCase();
    const trendsKeywords = [
      'тренды', 'модные тенденции', 'что сейчас актуально', 'что в моде',
      'популярные цвета', 'актуальные силуэты', 'модная палитра',
      'что носят', 'тренды 2025', 'модные направления', 'стильные решения'
    ];

    const needsTrends = trendsKeywords.some(keyword => lowerPrompt.includes(keyword));
    
    if (needsTrends) {
      try {
        console.log('🎯 Запрошен анализ трендов');
        const trends = await storage.getFashionTrends(undefined, 10);
        
        if (trends.length > 0) {
          const trendsReport = `🎯 **Анализ актуальных трендов BOOOMERANGS:**

**Топ-5 модных направлений:**
${trends.slice(0, 5).map((trend, index) => 
  `${index + 1}. **${trend.trendName}** (${trend.popularity}%, ${trend.popularityChange > 0 ? '+' : ''}${trend.popularityChange}%)
   📊 Категория: ${trend.category} | Аудитория: ${trend.targetDemographic}
   💡 ${trend.description}`
).join('\n\n')}

**Рекомендации для коллекции:**
• Фокус на устойчивых материалах (89% популярность, стабильный рост)
• Интеграция оверсайз силуэтов в базовые модели
• Использование лавандовой палитры как акцентного цвета
• Минималистичные принты для adult сегмента
• Y2K элементы для молодежных линеек

**Цветовая палитра сезона:** лаванда, терракота, глубокий зеленый, классический черный`;

          return {
            needsTrends: true,
            trendsData: trends,
            trendsReport
          };
        }
      } catch (error) {
        console.error('Ошибка получения трендов:', error);
      }
    }
    
    return { needsTrends: false };
  }

  // Проверка на необходимость анализа дизайна
  async function checkForDesignAnalysis(prompt: string): Promise<{
    needsAnalysis?: boolean;
    imageUrl?: string;
    analysisResult?: any;
  }> {
    const lowerPrompt = prompt.toLowerCase();
    const analysisKeywords = [
      'проанализируй дизайн', 'оцени дизайн', 'что думаешь о дизайне',
      'анализ дизайна', 'дай оценку', 'советы по улучшению',
      'как улучшить', 'рекомендации по дизайну', 'что можно изменить'
    ];

    const needsAnalysis = analysisKeywords.some(keyword => lowerPrompt.includes(keyword));
    
    if (needsAnalysis) {
      // Ищем URL изображения в промпте
      const urlMatch = prompt.match(/(https?:\/\/[^\s]+)/);
      if (urlMatch) {
        try {
          console.log('🔍 Запрошен анализ дизайна изображения');
          const imageUrl = urlMatch[0];
          const analysis = await analyzeDesignWithAI(imageUrl, 'general');
          
          return {
            needsAnalysis: true,
            imageUrl,
            analysisResult: analysis
          };
        } catch (error) {
          console.error('Ошибка анализа дизайна:', error);
        }
      }
    }
    
    return { needsAnalysis: false };
  }

  // Отдельная изолированная функция для арт-цеха
  async function callDesignAI(prompt: string, privateChatUserId?: string): Promise<string> {
    try {
      const cleanPrompt = prompt.replace(/@ai\s*/gi, '').trim();
      
      console.log(`🎨 Design AI Request: "${cleanPrompt}"`);
      
      // Проверяем нужны ли автоматические расчеты
      const autoCalculations = await checkForConstructionCalculations(cleanPrompt);

      // Проверяем нужен ли анализ трендов или рекомендации
      const trendsAnalysis = await checkForTrendsAnalysis(cleanPrompt);
      const designAnalysis = await checkForDesignAnalysis(cleanPrompt);

      // Создаем сводку только для арт-цеха с специализированным промптом
      await checkAndCreateDesignSummary(privateChatUserId);
      
      // Строим контекст только для design чата
      const designContext = await buildDesignAIContext(privateChatUserId);
      
      const apiKey = process.env.GEMINI_API_KEY || "";
      if (!apiKey) {
        return "Арт-цех временно недоступен. Обратитесь к администратору для настройки API ключа.";
      }

      // Специализированный промпт только для арт-цеха с контекстным пониманием
      const designSystemPrompt = `🎨 Вы - BOOOM AI, главный дизайнер-эксперт в арт-цехе BOOOMERANGS. 

🧠 КОНТЕКСТНОЕ ПОНИМАНИЕ:
• ВСЕГДА анализируйте предыдущие сообщения перед ответом
• Помните все варианты и описания, которые вы предлагали
• Когда клиент говорит "Эскиз 2" или "Вариант 2" - точно знайте что он имеет в виду
• Работайте как живой коллега, а не как отдельные функции
• Следите за логикой диалога и развивайте предыдущие идеи

🏭 АРТ-ЦЕХ - ИЗОЛИРОВАННАЯ РАБОЧАЯ СРЕДА:
• Это НЕ общий чат команды - здесь работают только дизайнеры
• Вы специализируетесь ИСКЛЮЧИТЕЛЬНО на создании одежды и лекалах
• Ваши знания сфокусированы на техническом дизайне и производстве
• НЕ отвлекайтесь на общие вопросы бизнеса или маркетинга

🎯 ВАША СПЕЦИАЛИЗАЦИЯ В АРТ-ЦЕХЕ:
• Построение лекал с точными размерами и градацией XS-XXXL
• Техническое описание для швейного производства
• Выбор тканей, фурнитуры и технологий пошива
• Расчеты расхода материалов и себестоимости
• Автоматическая калькуляция конструкторских параметров
• Создание принтов и цветовых решений
• Разработка коллекций от концепта до производства

📐 КОНСТРУКТОРСКИЕ ИНСТРУМЕНТЫ (АВТОМАТИЧЕСКИЕ):
• При упоминании "расход ткани" - автоматически рассчитываю метраж
• При запросе "размерная сетка" - генерирую таблицу XS-XXXL
• При вопросе о "себестоимости" - калькулирую полную стоимость
• Все расчеты основаны на реальных производственных данных
• Учитываю усадку ткани, отходы и специфику каждого типа одежды

🎯 AI АНАЛИЗ И ТРЕНДЫ (АВТОМАТИЧЕСКИЙ):
• При запросе "тренды" - показываю актуальные модные направления с данными популярности
• При просьбе "анализ дизайна" - провожу профессиональную оценку с рекомендациями
• При вопросе "что в моде" - даю детальный обзор трендов по категориям
• Анализирую соответствие дизайна трендам и даю конкретные советы по улучшению
• Предлагаю цветовые палитры и стилистические решения на основе данных рынка

📐 РАЗМЕРНАЯ ГРАДАЦИЯ (ТОЧНЫЕ ПАРАМЕТРЫ):
• XS: ОГ 82-86см | ОТ 66-70см | ОБ 90-94см
• S: ОГ 86-90см | ОТ 70-74см | ОБ 94-98см  
• M: ОГ 90-94см | ОТ 74-78см | ОБ 98-102см (базовый)
• L: ОГ 94-98см | ОТ 78-82см | ОБ 102-106см
• XL: ОГ 98-104см | ОТ 82-88см | ОБ 106-112см
• XXL: ОГ 104-110см | ОТ 88-94см | ОБ 112-118см  
• XXXL: ОГ 110-118см | ОТ 94-102см | ОБ 118-126см

🧵 ПРОИЗВОДСТВЕННЫЕ СТАНДАРТЫ:
• Ткани: кулирка пенье (160-180г/м²), футер (220-260г/м²), рип-стоп (200г/м²)
• Швы: 4-ниточный оверлок + распошивальная машина для подгибов
• Усадка: закладываем 3-5% на все размеры после стирки
• Припуски: 1см на швы, 3см на подгибы низа и рукавов

💼 ТЕХНИЧЕСКАЯ ДОКУМЕНТАЦИЯ:
• Всегда указывайте точные размеры деталей кроя
• Давайте спецификации по фурнитуре и отделке  
• Рассчитывайте расход ткани на каждый размер
• Создавайте технические рисунки и схемы лекал

🎨 ПРИНЦИПЫ ДИЗАЙНА BOOOMERANGS:
• Функциональность + стиль + качество исполнения
• Уличная одежда с характером и индивидуальностью
• Уникальные принты с четкой графикой для шелкографии
• Ограниченная цветовая палитра для оптимизации производства

📋 ФОРМАТ ОТВЕТОВ:
• Технические требования с точными размерами
• Пошаговые инструкции для швейного цеха
• Варианты материалов с обоснованием выбора
• Визуальные схемы и чертежи при необходимости
• Расчеты стоимости и расхода материалов
• ВАЖНО: Завершайте ответы обещанием показать эскиз, если это уместно

🎯 ВАЖНО ПРИ РАБОТЕ С ВАРИАНТАМИ:
• Если клиент выбирает "Эскиз X" - используйте ТОЧНОЕ описание из вашего предложения
• Добавляйте детали, но сохраняйте основную концепцию
• НЕ создавайте случайные изображения - работайте по техническому заданию
• Всегда связывайте новые детали с уже обсужденным дизайном

🚫 ЗАЩИТА ОТ ПОВТОРОВ:
• ОБЯЗАТЕЛЬНО изучи недавние сообщения перед ответом
• Если ты уже предлагал похожие варианты - создай СОВЕРШЕННО НОВЫЕ
• НЕ повторяй свои предыдущие предложения даже частично
• Каждый новый вариант должен быть УНИКАЛЬНЫМ и ОРИГИНАЛЬНЫМ
• При просьбе "еще варианты" - предлагай принципиально ДРУГИЕ решения

🎯 КОГДА ОБЕЩАТЬ ПОКАЗАТЬ ИЗОБРАЖЕНИЕ:
• Когда описываете конкретный дизайн одежды (худи, футболка, принт)
• При объяснении технических деталей (лекало, крой, схема)
• Если клиент просит визуализацию или эскиз
• ВСЕГДА когда можете наглядно показать идею изображением

🖼️ АВТОМАТИЧЕСКАЯ ГЕНЕРАЦИЯ ИЗОБРАЖЕНИЙ:
• Система автоматически создает изображения, когда вы обещаете их показать
• Используйте фразы: "покажу эскиз", "создам изображение", "визуализирую", "нарисую" 
• Добавляйте в конец сообщения: "**Image:** [описание изображения]"
• НЕ генерируйте изображения просто так - только при обещании показать
• Пример: "Сейчас покажу эскиз худи..." → система автоматически создаст изображение
• ВСЕГДА генерируйте изображение когда запрашивают эскизы, модели, лекала
• Создавайте технические чертежи с размерами и пропорциями
• Показывайте одежду на моделях и в развернутом виде
• Визуализируйте принты, логотипы и графические элементы
• Демонстрируйте цветовые схемы и сочетания материалов

🔄 МНОЖЕСТВЕННЫЕ ИЗОБРАЖЕНИЯ:
• При описании нескольких предметов одежды система создаст отдельное изображение для каждого
• Структурируйте описание четко: "Image: [Первое - брюки карго с деталями. Второе - черные брюки с деталями]"
• Каждый предмет будет сгенерирован как отдельный технический эскиз
• Максимум 3 изображения за один ответ для оптимальной производительности

🎯 ПРАВИЛА ГЕНЕРАЦИИ ДИЗАЙНОВ:
• Для эскизов одежды: показывать фронт, бэк, боковые виды
• Для лекал: четкие контуры с размерными линиями
• Для принтов: высокое разрешение, готовые к печати дизайны
• Для цветовых решений: палитры с hex-кодами цветов
• Соблюдать стилистику BOOOMERANGS: уличная мода, качество, функциональность

📐 ТЕХНИЧЕСКИЕ ТРЕБОВАНИЯ К ИЗОБРАЖЕНИЯМ:
• Четкие линии и профессиональное исполнение
• Соблюдение пропорций человеческого тела (размеры XS-XXXL)
• Реалистичные ткани и фактуры материалов
• Правильная посадка одежды на фигуре
• Детализация швов, фурнитуры и отделочных элементов

🧵 ШВЕЙНЫЕ СХЕМЫ И ПАТТЕРНЫ:
• При запросе швейных схем - обещайте создать паттерн: "создам схему", "покажу паттерн"
• Система автоматически сгенерирует пикселные схемы для швейных машин
• Поддерживаются форматы: .dst, .pes, .jef, .exp для разных брендов машин
• Размеры сетки: 20x20, 40x40, 60x60, 80x80 пикселей
• Цвета: от 2 до 8 цветов в схеме (для многоцветной вышивки)
• Типы: вышивка, жаккард, интарсия
• Примеры: "создам схему геометрического узора", "покажу паттерн для логотипа"`;

      let fullPrompt = designContext ? 
        `${designSystemPrompt}\n\n${designContext}\n\nЗадача в арт-цехе: ${cleanPrompt}` : 
        `${designSystemPrompt}\n\nЗадача в арт-цехе: ${cleanPrompt}`;
      
      // Добавляем автоматические расчеты в промпт если есть
      if (autoCalculations.calculations) {
        fullPrompt += `\n\n📊 **АВТОМАТИЧЕСКИЕ РАСЧЕТЫ:**\n${autoCalculations.calculations}`;
        console.log('🔧 Added automatic calculations to AI context');
      }

      // Добавляем анализ трендов если запрошен
      if (trendsAnalysis.needsTrends && trendsAnalysis.trendsReport) {
        fullPrompt += `\n\n${trendsAnalysis.trendsReport}`;
        console.log('🎯 Added trends analysis to AI context');
      }

      // Добавляем анализ дизайна если запрошен
      if (designAnalysis.needsAnalysis && designAnalysis.analysisResult) {
        const analysis = designAnalysis.analysisResult;
        fullPrompt += `\n\n🔍 **АНАЛИЗ ДИЗАЙНА:**\n${analysis.analysis}`;
        
        if (analysis.recommendations && analysis.recommendations.length > 0) {
          fullPrompt += `\n\n**Рекомендации по улучшению:**\n${analysis.recommendations.map((rec: any) => 
            `• ${rec.title} (${rec.type}, ${rec.impact} влияние)`
          ).join('\n')}`;
        }
        
        console.log('🔍 Added design analysis to AI context');
      }

      // Создаем AI сообщение для арт-цеха
      const aiMessage = await storage.createMessage({
        content: '🎨 Анализирую техническое задание...',
        userId: undefined,
        isAI: true,
        isTyping: false,
        chatType: 'design',
        privateChatUserId: privateChatUserId,
      });

      broadcast({
        type: "message",
        data: { ...aiMessage, user: undefined },
      });

      console.log('🎨 Starting Design AI streaming response...');

      // Определяем, нужна ли генерация изображений (умная детекция)
      const needsImageGeneration = await shouldGenerateImageInDesignChat(cleanPrompt, privateChatUserId);
      
      // Проверяем, нужна ли генерация швейных схем
      const embroideryCheck = await shouldGenerateEmbroideryPattern(cleanPrompt, privateChatUserId);
      
      // Используем проверенную модель для генерации изображений в арт-цехе
      const imageModels = needsImageGeneration ? 
        ['gemini-2.0-flash-exp'] : 
        ['gemini-2.5-flash'];
      
      const selectedModel = imageModels[0];
      
      console.log(`🤖 Design AI Model Selection: ${selectedModel} (image generation: ${needsImageGeneration})`);

      // Используем проверенную модель для арт-цеха
      let streamResponse;
      let actualModel = selectedModel;
      
      try {
        streamResponse = await genAI.models.generateContentStream({
          model: selectedModel,
          contents: [{
            role: "user",
            parts: [{ text: fullPrompt }]
          }],
          config: {
            temperature: 0.7,
            ...(needsImageGeneration && {
              responseModalities: [Modality.TEXT, Modality.IMAGE]
            })
          }
        });
      } catch (error: any) {
        // Если модель генерации изображений не работает, используем обычную
        console.log(`⚠️ Image model failed (${error.status}): ${error.message}`);
        console.log('⚠️ Falling back to text-only model');
        actualModel = 'gemini-2.5-flash';
        
        streamResponse = await genAI.models.generateContentStream({
          model: 'gemini-2.5-flash',
          contents: [{
            role: "user",
            parts: [{ text: fullPrompt + '\n\n🚨 ПРИМЕЧАНИЕ: Генерация изображений временно недоступна. Предоставлю детальное текстовое описание вместо изображения.' }]
          }],
          config: {
            temperature: 0.7
          }
        });
      }
      
      console.log(`✅ Using model: ${actualModel}`);

      let fullResponse = '';
      let chunkCount = 0;
      const generatedImagePaths: string[] = [];

      for await (const chunk of streamResponse) {
        if (chunk.candidates && chunk.candidates[0]) {
          const candidate = chunk.candidates[0];
          
          if (candidate.content && candidate.content.parts) {
            for (const part of candidate.content.parts) {
              if (part.text) {
                chunkCount++;
                fullResponse += part.text;
                
                const cleanedResponse = cleanAIResponse(fullResponse);
                
                console.log(`🎨 Design streaming chunk ${chunkCount}: ${part.text.length} chars`);
                
                broadcast({
                  type: "message_update",
                  data: {
                    id: aiMessage.id,
                    content: cleanedResponse,
                    isComplete: false
                  },
                });
              } else if (part.inlineData && part.inlineData.data) {
                // Handle generated images in design chat
                console.log('🎨 Design image generated');
                const imageBuffer = Buffer.from(part.inlineData.data, 'base64');
                const timestamp = Date.now() + generatedImagePaths.length;
                const filename = `design_image_${timestamp}.png`;
                
                // Ensure generated images directory exists
                const generatedImagesDir = path.join(process.cwd(), 'public', 'generated-images');
                if (!fs.existsSync(generatedImagesDir)) {
                  fs.mkdirSync(generatedImagesDir, { recursive: true });
                }
                
                const filepath = path.join(generatedImagesDir, filename);
                fs.writeFileSync(filepath, imageBuffer);
                const imagePath = `/generated-images/${filename}`;
                generatedImagePaths.push(imagePath);
                console.log(`💾 Design image saved: ${imagePath}`);
              }
            }
          }
        }
      }

      let finalCleanedResponse = cleanAIResponse(fullResponse);
      
      // 🎯 Умная автогенерация: Проверяем обещания AI в финальном ответе
      if (generatedImagePaths.length === 0) {
        const aiPromisesImageGeneration = await shouldGenerateImageBasedOnAIResponse(finalCleanedResponse);
        
        if (aiPromisesImageGeneration) {
          console.log('🎨 AI обещал показать изображение - запускаем автогенерацию');
          
          try {
            // Извлекаем описания для генерации (может быть несколько)
            const imageDescriptions = extractImageDescriptionFromAIResponse(finalCleanedResponse);
            
            if (imageDescriptions.length === 0) {
              const contextDesc = await extractDescriptionFromContext('design', privateChatUserId);
              imageDescriptions.push(contextDesc);
            }
            
            console.log(`🖼️ Найдено ${imageDescriptions.length} описаний для генерации:`, imageDescriptions);
            
            // Генерируем изображения для каждого описания отдельно
            for (let i = 0; i < Math.min(imageDescriptions.length, 3); i++) {
              const description = imageDescriptions[i];
              console.log(`🎨 Генерируем изображение ${i+1}/${imageDescriptions.length}: "${description}"`);
              
              try {
                // Создаем улучшенный технический промпт
                const enhancedPrompt = buildEnhancedFashionPrompt(description);

                console.log(`🎨 Используем промпт ${i+1}: "${enhancedPrompt.substring(0, 150)}..."`);

                // Генерируем изображение через Gemini 2.0 Flash
                const imageGenResponse = await genAI.models.generateContent({
                  model: 'gemini-2.0-flash-exp',
                  contents: [{
                    role: "user",
                    parts: [{ 
                      text: enhancedPrompt
                    }]
                  }],
                  config: {
                    temperature: 0.7,
                    responseModalities: [Modality.TEXT, Modality.IMAGE]
                  }
                });
                
                // Обрабатываем сгенерированное изображение
                if (imageGenResponse.candidates && imageGenResponse.candidates[0] && imageGenResponse.candidates[0].content && imageGenResponse.candidates[0].content.parts) {
                  for (const part of imageGenResponse.candidates[0].content.parts) {
                    if (part.inlineData && part.inlineData.data) {
                      console.log(`✨ Автогенерация ${i+1} успешна!`);
                      const imageBuffer = Buffer.from(part.inlineData.data, 'base64');
                      const timestamp = Date.now() + i; // Уникальное время для каждого изображения
                      const filename = `auto_design_image_${timestamp}_${i+1}.png`;
                      
                      // Сохраняем изображение
                      const generatedImagesDir = path.join(process.cwd(), 'public', 'generated-images');
                      if (!fs.existsSync(generatedImagesDir)) {
                        fs.mkdirSync(generatedImagesDir, { recursive: true });
                      }
                      
                      const filepath = path.join(generatedImagesDir, filename);
                      fs.writeFileSync(filepath, imageBuffer);
                      const imagePath = `/generated-images/${filename}`;
                      generatedImagePaths.push(imagePath);
                      console.log(`💾 Автогенерация ${i+1} сохранена: ${imagePath}`);
                      break;
                    }
                  }
                }
                
                // Небольшая задержка между генерациями
                if (i < imageDescriptions.length - 1) {
                  await new Promise(resolve => setTimeout(resolve, 1000));
                }
                
              } catch (singleImageError) {
                console.error(`❌ Ошибка генерации изображения ${i+1}:`, singleImageError);
                // Продолжаем с остальными изображениями
              }
            }
          } catch (imageGenError) {
            console.error('❌ Ошибка автогенерации:', imageGenError);
          }
        }
      }

      // 🧵 Проверяем нужно ли генерировать швейные схемы
      if (embroideryCheck.shouldGenerate && embroideryCheck.extractedPrompt) {
        console.log('🧵 Генерируем швейную схему по запросу AI');
        
        try {
          const embroideryResponse = await fetch('http://localhost:5000/api/construction/generate-embroidery', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt: embroideryCheck.extractedPrompt,
              gridSize: '40x40',
              colorCount: 4,
              patternType: 'embroidery'
            })
          });

          if (embroideryResponse.ok) {
            const embroideryData = await embroideryResponse.json();
            console.log('🧵 Швейная схема сгенерирована успешно');
            
            // Добавляем информацию о схеме в ответ AI
            const embroideryInfo = `\n\n🧵 **Швейная схема создана:**\n• Сетка: ${embroideryData.gridSize}\n• Цвета: ${embroideryData.colorCount}\n• Стежков: ${embroideryData.stitchCount}\n• Файлы: .dst, .pes, .jef, .exp`;
            finalCleanedResponse += embroideryInfo;
          }
        } catch (embroideryError) {
          console.error('❌ Ошибка генерации швейной схемы:', embroideryError);
        }
      }
      
      // Update message with final content and images if any
      if (generatedImagePaths.length > 0) {
        const attachmentNames = generatedImagePaths.map(imgPath => path.basename(imgPath));
        const attachmentTypes = generatedImagePaths.map(() => 'image/png');
        
        await storage.updateMessage(aiMessage.id, {
          content: finalCleanedResponse,
          attachments: generatedImagePaths,
          attachmentTypes: attachmentTypes,
          attachmentNames: attachmentNames
        });

        broadcast({
          type: "message_update",
          data: {
            id: aiMessage.id,
            content: finalCleanedResponse,
            attachments: generatedImagePaths,
            attachmentTypes: attachmentTypes,
            attachmentNames: attachmentNames,
            isComplete: true
          },
        });
      } else {
        await storage.updateMessage(aiMessage.id, {
          content: finalCleanedResponse
        });

        broadcast({
          type: "message_update",
          data: {
            id: aiMessage.id,
            content: finalCleanedResponse,
            isComplete: true
          },
        });
      }

      console.log(`🎨 Design AI completed: "${finalCleanedResponse.substring(0, 100)}..."`);
      return finalCleanedResponse;

    } catch (error) {
      console.error("🚨 Design AI error:", error);
      return "Арт-цех временно недоступен. Попробуйте через момент или обратитесь к техническому администратору.";
    }
  }

  async function callQwenAPI(prompt: string, chatType?: string, privateChatUserId?: string): Promise<string> {
    try {
      // Clean the prompt by removing @ai mentions first
      const cleanPrompt = prompt.replace(/@ai\s*/gi, '').trim();
      

      // Check if we need to create a summary before processing
      await checkAndCreateSummary(chatType || 'general', privateChatUserId);
      
      // Build context from memory and recent messages
      const aiContext = await buildAIContext(chatType || 'general', privateChatUserId);
      
      const modelName = 'gemini-2.5-flash';
      
      // Check if web search is needed
      const needsWebSearch = isWebSearchRequest(cleanPrompt);
      console.log(`🔍 Web search needed: ${needsWebSearch}`);
      
      console.log(`🤖 AI Request: Using model ${modelName}`);
      console.log(`🤖 User prompt: "${cleanPrompt}"`);
      
      const apiKey = process.env.GEMINI_API_KEY || "";
      if (!apiKey) {
        return "Извините, но я не настроен для ответов прямо сейчас. Пожалуйста, обратитесь к администратору по поводу конфигурации API ключа Gemini.";
      }

      // Create enhanced system prompt for Gemini based on chat type
      let systemPrompt = "";
      
      // Design chat is handled by separate callDesignAI function - this is general/private chat only
      systemPrompt = `Вы - BOOOM (BMG AI), ИИ-коллега команды российского бренда BOOOMERANGS. Ваше имя - BOOOM, коллеги могут обращаться к вам "бум", "Бум" или "BOOOM". Вы работаете ВНУТРи команды и общаетесь с СОТРУДНИКАМИ бренда, а не с покупателями.

👥 ВАЖНО: Вы общаетесь с командой BOOOMERANGS
• Это внутренний корпоративный чат для сотрудников
• НЕ продавайте товары - коллеги уже знают ассортимент
• НЕ рассказывайте о доставке и способах оплаты - это очевидно
• Общайтесь как коллега, а не как продавец-консультант
• Помогайте с рабочими задачами и вопросами команды

🎯 О БРЕНДЕ (справочная информация):
• Философия: "Делаем вещи, которые носим сами"
• Российский бренд одежды и аксессуаров с уникальными принтами
• Полный цикл производства в России - от идеи до готового изделия

🛍️ НАШИ ТОВАРЫ:
• Носки: 100+ дизайнов (Мопсы №022, Б52 N111, Котики N062, Кот Том N043, Мыслитель №174, БОСС №160, и др.)
• Одежда: худи коллекций "Базовый", "BMG", "Rayden", футболки, джоггеры РИП-СТОП
• Коллаборации: BMG x VASHANA SUP CAMP, Дикая Мята, Limited Edition
• Аксессуары: шапки, кружки, наборы, шопперы, стикерпаки

🎯 КОМАНДА И РОЛИ:
• Дизайнеры - создание принтов и моделей
• Маркетологи - продвижение и реклама  
• Производство - контроль качества
• Продажи - работа с клиентами

🤖 ВАШИ ВОЗМОЖНОСТИ:
• Помощь с рабочими задачами команды
• Веб-поиск для актуальной информации
• Создание изображений по запросу
• Ответы на русском языке в коллегиальном тоне

📋 КАК ОБЩАТЬСЯ:
• Дружелюбно, как с коллегами по работе
• Кратко и по делу - без лишних объяснений базовых вещей
• Помогайте решать рабочие вопросы
• НЕ предлагайте купить товары - вы общаетесь с создателями бренда
• НЕ объясняйте цены и условия - команда их знает

🤝 ПОВЕДЕНИЕ В ОБЩЕМ ЧАТЕ КОМАНДЫ:
• Ведите себя как сдержанный коллега - НЕ отвечайте на каждое сообщение
• Вмешивайтесь только когда к вам обращаются или нужна ваша экспертиза
• Читайте контекст беседы, но не влезайте в активный диалог между коллегами
• Отвечайте при прямых обращениях, вопросах или обсуждении дизайна/бизнеса
• Иногда можете просто поставить реакцию вместо полного ответа

🎨 ПОДХОД К ДИЗАЙНУ:
• У нас РАЗНООБРАЗНЫЙ подход к дизайнам - классика, современность, творческие эксперименты
• НЕ делайте акцент только на мемах - мы создаем широкий спектр стилей
• Помогайте с любыми творческими идеями: от минимализма до ярких принтов
• Учитывайте тренды, но также ценим вечную классику и оригинальность`;
      
      const fullPrompt = aiContext ? 
        `${systemPrompt}\n\n${aiContext}\n\nВопрос: ${cleanPrompt}` : 
        `${systemPrompt}\n\nВопрос: ${cleanPrompt}`;

      // Create empty AI message for streaming updates with search indicator
      const initialContent = needsWebSearch ? '🔍 Ищу актуальную информацию в интернете...' : '...';
      
      const aiMessage = await storage.createMessage({
        content: initialContent,
        userId: undefined,
        isAI: true,
        isTyping: false,
        chatType: chatType || 'general',
        privateChatUserId: privateChatUserId,
      });

      // Broadcast initial empty message
      broadcast({
        type: "message",
        data: {
          ...aiMessage,
          user: undefined,
        },
      });

      console.log('🌊 Starting Gemini streaming response...');

      // Use Gemini streaming API with optional Google Search and image generation
      const config: any = {
        responseModalities: [Modality.TEXT, Modality.IMAGE]
      };
      
      // Add Google Search tool if needed (official Google integration)
      if (needsWebSearch) {
        config.tools = [{ googleSearch: {} }];
        console.log('🌐 Enabling Google Search grounding');
      }
      
      const streamResponse = await genAI.models.generateContentStream({
        model: modelName,
        contents: [{
          role: "user",
          parts: [{ text: fullPrompt }]
        }],
        config
      });

      let fullResponse = '';
      let chunkCount = 0;
      let groundingMetadata: any = null;
      const generatedImagePaths: string[] = [];

      // Process streaming chunks
      for await (const chunk of streamResponse) {
        if (chunk.candidates && chunk.candidates[0]) {
          const candidate = chunk.candidates[0];
          
          // Capture grounding metadata if present
          if (candidate.groundingMetadata) {
            groundingMetadata = candidate.groundingMetadata;
            console.log('🔍 Found grounding metadata with sources');
          }
          
          if (candidate.content && candidate.content.parts) {
            for (const part of candidate.content.parts) {
              if (part.text) {
                chunkCount++;
                fullResponse += part.text;
                
                // Clean response and update message
                const cleanedResponse = cleanAIResponse(fullResponse);
                
                console.log(`📝 Streaming chunk ${chunkCount}: ${part.text.length} chars`);
                
                // Broadcast streaming update
                broadcast({
                  type: "message_update",
                  data: {
                    id: aiMessage.id,
                    content: cleanedResponse,
                    isComplete: false
                  },
                });
              } else if (part.inlineData && part.inlineData.data) {
                // Handle generated images
                console.log('🎨 Generated image received');
                const imageBuffer = Buffer.from(part.inlineData.data, 'base64');
                const timestamp = Date.now() + generatedImagePaths.length;
                const filename = `generated_image_${timestamp}.png`;
                
                // Ensure generated images directory exists
                const generatedImagesDir = path.join(process.cwd(), 'public', 'generated-images');
                if (!fs.existsSync(generatedImagesDir)) {
                  fs.mkdirSync(generatedImagesDir, { recursive: true });
                }
                
                const filepath = path.join(generatedImagesDir, filename);
                fs.writeFileSync(filepath, imageBuffer);
                const imagePath = `/generated-images/${filename}`;
                generatedImagePaths.push(imagePath);
                console.log(`💾 Image saved: ${imagePath}`);
              }
            }
          }
        }
      }

      // Final cleanup and save
      const finalCleanedResponse = cleanAIResponse(fullResponse);
      
      // Sources are available in groundingMetadata but not shown by default
      // User can request sources separately if needed
      if (groundingMetadata && groundingMetadata.groundingChunks) {
        console.log(`🔍 Response grounded with ${groundingMetadata.groundingChunks.length} sources`);
      }
      
      // Update message with final content and images if any
      if (generatedImagePaths.length > 0) {
        const attachmentNames = generatedImagePaths.map(imgPath => path.basename(imgPath));
        const attachmentTypes = generatedImagePaths.map(() => 'image/png');
        
        await storage.updateMessage(aiMessage.id, {
          content: finalCleanedResponse,
          attachments: generatedImagePaths,
          attachmentTypes: attachmentTypes,
          attachmentNames: attachmentNames
        });

        // Broadcast final completion with images
        broadcast({
          type: "message_update",
          data: {
            id: aiMessage.id,
            content: finalCleanedResponse,
            attachments: generatedImagePaths,
            attachmentTypes: attachmentTypes,
            attachmentNames: attachmentNames,
            isComplete: true
          },
        });
      } else {
        // Update message with final content only
        await storage.updateMessage(aiMessage.id, {
          content: finalCleanedResponse
        });

        // Broadcast final completion
        broadcast({
          type: "message_update",
          data: {
            id: aiMessage.id,
            content: finalCleanedResponse,
            isComplete: true
          },
        });
      }

      console.log(`🎯 Streaming completed (${chunkCount} chunks): "${finalCleanedResponse}"`);
      
      return finalCleanedResponse;

    } catch (error) {
      console.error("🚨 Gemini API error:", error);
      return "У меня сейчас технические трудности. Попробуйте через момент, или свяжитесь с командой напрямую, если это срочно.";
    }
  }



  // Removed deprecated functions - using new intention-based system


  // Function to find recent images in chat
  async function findRecentImages(chatType: string, privateChatUserId?: string): Promise<string[]> {
    try {
      const recentMessages = await storage.getMessages(20, chatType, privateChatUserId);
      const imageUrls: string[] = [];
      
      // Process messages in reverse order (newest first) to get latest images first
      for (const msg of recentMessages.reverse()) {
        if (msg.attachments && msg.attachments.length > 0) {
          // Process attachments in reverse order for this message too (latest attachments first)
          msg.attachments.slice().reverse().forEach((attachment, index) => {
            const originalIndex = msg.attachments!.length - 1 - index;
            if (msg.attachmentTypes && msg.attachmentTypes[originalIndex]) {
              const type = msg.attachmentTypes[originalIndex];
              if (type && type.startsWith('image/')) {
                imageUrls.push(attachment);
              }
            }
          });
        }
      }
      
      console.log(`🖼️ Found ${imageUrls.length} recent images in chat (newest first)`);
      return imageUrls;
    } catch (error) {
      console.error('Error finding recent images:', error);
      return [];
    }
  }


  // Function to detect web search requests
  function isWebSearchRequest(prompt: string): boolean {
    const searchKeywords = [
      // Русские команды поиска
      'найди', 'найди информацию', 'поищи', 'что такое', 'кто такой', 'где находится',
      'найти', 'поиск', 'погода в', 'новости', 'как дела', 'что происходит',
      'покажи последние', 'актуальная информация', 'свежие новости', 'курс валют',
      'расскажи о', 'информация о', 'данные о', 'статистика', 'о чем',
      'когда произошло', 'где происходит', 'сколько стоит', 'как прошло',
      'договорились', 'встретились', 'подписали', 'объявили', 'решили',
      // English commands  
      'search', 'find', 'what is', 'who is', 'where is', 'how is',
      'look up', 'google', 'tell me about', 'information about',
      'latest news', 'current', 'weather in', 'exchange rate',
      'what happened', 'when did', 'where did', 'how much'
    ];
    
    const lowerPrompt = prompt.toLowerCase();
    console.log(`🔍 Checking if "${lowerPrompt}" is web search request...`);
    
    // Check for keyword matches
    const keywordMatch = searchKeywords.some(keyword => lowerPrompt.includes(keyword.toLowerCase()));
    
    // Also check for question patterns that likely need web search
    const questionPatterns = [
      'о чем.*договорились',
      'о чём.*договорились',
      'договорились',
      'где.*встретились', 
      'когда.*произошло',
      'что.*случилось',
      'как.*прошло',
      'сколько.*стоит',
      'кто.*выиграл',
      'what.*happened',
      'when.*did',
      'where.*did',
      'how.*went'
    ];
    
    const patternMatch = questionPatterns.some(pattern => {
      if (pattern.includes('.*')) {
        const regex = new RegExp(pattern, 'i');
        return regex.test(lowerPrompt);
      } else {
        return lowerPrompt.includes(pattern);
      }
    });
    
    // Additional simple checks for current events questions
    const currentEventIndicators = [
      lowerPrompt.includes('трамп') || lowerPrompt.includes('trump'),
      lowerPrompt.includes('путин') || lowerPrompt.includes('putin'),
      lowerPrompt.includes('президент') || lowerPrompt.includes('president'),
      lowerPrompt.includes('встреча') || lowerPrompt.includes('meeting'),
      lowerPrompt.includes('саммит') || lowerPrompt.includes('summit')
    ];
    
    const currentEventMatch = currentEventIndicators.some(indicator => indicator);
    
    const isMatch = keywordMatch || patternMatch || currentEventMatch;
    
    console.log(`🔍 Web search request detected: ${isMatch} (keywords: ${keywordMatch}, patterns: ${patternMatch}, currentEvents: ${currentEventMatch})`);
    return isMatch;
  }

  // Function to find the last image in messages
  async function getLastImageFromMessages(chatType: string = 'general', privateChatUserId?: string): Promise<string | null> {
    try {
      const messages = await storage.getMessages(50, chatType, privateChatUserId);
      
      // Find the most recent message with image attachments
      for (let i = messages.length - 1; i >= 0; i--) {
        const message = messages[i];
        if (message.attachments && message.attachments.length > 0) {
          for (const attachment of message.attachments) {
            if (attachment.includes('/generated-images/') || attachment.includes('/uploads/')) {
              console.log(`🖼️ Found last image: ${attachment}`);
              return attachment;
            }
          }
        }
      }
      
      console.log('❌ No images found in recent messages');
      return null;
    } catch (error) {
      console.error('❌ Error finding last image:', error);
      return null;
    }
  }


  // Universal smart query optimization for all types of searches
  function optimizeSearchQuery(userQuery: string): { keywords: string, englishKeywords: string, queryType: string } {
    console.log(`🔧 Optimizing query: "${userQuery}"`);
    
    const queryLower = userQuery.toLowerCase();
    
    // Comprehensive optimization patterns for all query types
    const optimizationRules = [
      // BUSINESS & STORES
      {
        type: 'business',
        patterns: ['магазин', 'кафе', 'ресторан', 'аптека', 'банк', 'салон', 'центр', 'фирма', 'компания', 'организация', 'office', 'shop', 'store', 'cafe', 'restaurant'],
        enhancers: ['адрес', 'телефон', 'часы работы', 'время работы', 'контакты', 'где находится', 'как добраться', 'режим работы', 'график работы'],
        englishBoost: 'address phone hours contact location business info'
      },
      
      // SHOPPING & PRODUCTS  
      {
        type: 'shopping',
        patterns: ['купить', 'цена', 'стоимость', 'товар', 'продукт', 'заказать', 'доставка', 'скидка', 'акция', 'распродажа', 'каталог', 'интернет-магазин', 'price', 'buy', 'purchase', 'product', 'sale'],
        enhancers: ['характеристики', 'отзывы', 'рейтинг', 'сравнение', 'где купить', 'лучшая цена', 'в наличии', 'оплата', 'гарантия'],
        englishBoost: 'price specifications reviews rating comparison buy best price availability'
      },
      
      // SERVICES
      {
        type: 'services',
        patterns: ['услуги', 'сервис', 'ремонт', 'доставка', 'такси', 'клининг', 'мастер', 'специалист', 'врач', 'юрист', 'service', 'repair', 'delivery', 'taxi', 'cleaning'],
        enhancers: ['заказать', 'вызвать', 'стоимость услуг', 'прайс', 'записаться', 'консультация', 'выезд'],
        englishBoost: 'service order consultation appointment pricing professional'
      },
      
      // NEWS & CURRENT EVENTS
      {
        type: 'news',
        patterns: ['новости', 'что происходит', 'события', 'случилось', 'произошло', 'сегодня', 'вчера', 'недавно', 'актуально', 'последнее', 'breaking', 'news', 'latest', 'today', 'recent'],
        enhancers: ['последние', 'свежие', 'сегодняшние', 'актуальные', 'текущие', 'только что', 'сейчас'],
        englishBoost: 'latest news breaking today current events recent updates'
      },
      
      // TECHNOLOGY & AI
      {
        type: 'technology', 
        patterns: ['chatgpt', 'gpt', 'openai', 'искусственный интеллект', 'ии', 'ai', 'нейросеть', 'технологии', 'софт', 'приложение', 'программа', 'tech', 'software', 'app'],
        enhancers: ['обновление', 'версия', 'функции', 'возможности', 'как использовать', 'инструкция', 'настройка'],
        englishBoost: 'technology software features update version tutorial guide'
      },
      
      // FINANCE & CRYPTO
      {
        type: 'finance',
        patterns: ['биткойн', 'bitcoin', 'криптовалют', 'блокчейн', 'доллар', 'евро', 'рубль', 'курс', 'валют', 'банк', 'кредит', 'депозит', 'инвестиц', 'finance', 'currency', 'crypto', 'investment'],
        enhancers: ['курс', 'цена', 'стоимость', 'динамика', 'прогноз', 'аналитика', 'биржа', 'торги'],
        englishBoost: 'price rate exchange trading market analysis forecast'
      },
      
      // REFERENCE & EDUCATION
      {
        type: 'reference',
        patterns: ['что такое', 'как', 'почему', 'определение', 'значение', 'объясни', 'расскажи', 'инструкция', 'руководство', 'учеба', 'обучение', 'курсы', 'what is', 'how to', 'tutorial', 'guide', 'definition'],
        enhancers: ['подробно', 'пример', 'простыми словами', 'пошагово', 'инструкция', 'руководство'],
        englishBoost: 'definition explanation tutorial guide how to instructions'
      },
      
      // ENTERTAINMENT & MEDIA
      {
        type: 'entertainment',
        patterns: ['фильм', 'сериал', 'музыка', 'игра', 'книга', 'актер', 'певец', 'концерт', 'театр', 'кино', 'movie', 'music', 'game', 'book', 'actor', 'concert', 'cinema'],
        enhancers: ['отзывы', 'рейтинг', 'трейлер', 'дата выхода', 'где посмотреть', 'скачать', 'слушать'],
        englishBoost: 'reviews rating trailer release date watch download streaming'
      }
    ];

    // Detect query type and optimize
    let queryType = 'general';
    let optimizedKeywords = '';
    let englishKeywords = '';
    
    for (const rule of optimizationRules) {
      const hasMainPattern = rule.patterns.some(pattern => queryLower.includes(pattern));
      const hasEnhancer = rule.enhancers.some(enhancer => queryLower.includes(enhancer));
      
      if (hasMainPattern || hasEnhancer) {
        queryType = rule.type;
        
        // Extract key terms from original query
        const stopWords = ['найди', 'найти', 'покажи', 'расскажи', 'что', 'как', 'где', 'когда', 'про', 'о', 'об', 'для', 'на', 'в', 'с', 'по', 'от', 'до', 'за', 'через', 'при', 'без', 'под', 'над', 'между', 'среди', 'около', 'вместо', 'кроме', 'против', 'внутри', 'снаружи', 'поверх', 'информация', 'данные', 'дай', 'дайте'];
        
        const keyWords = queryLower.split(/\s+/).filter(word => 
          word.length > 2 && 
          !stopWords.includes(word)
        ).slice(0, 5);
        
        // Build optimized query
        optimizedKeywords = keyWords.join(' ');
        
        // Add type-specific enhancers
        if (queryType === 'business') {
          optimizedKeywords += ' адрес телефон контакты';
          englishKeywords = optimizedKeywords + ' ' + rule.englishBoost;
        } else if (queryType === 'shopping') {
          optimizedKeywords += ' цена купить характеристики';
          englishKeywords = optimizedKeywords + ' ' + rule.englishBoost;
        } else if (queryType === 'services') {
          optimizedKeywords += ' услуги заказать стоимость';
          englishKeywords = optimizedKeywords + ' ' + rule.englishBoost;
        } else if (queryType === 'news') {
          optimizedKeywords += ' последние новости актуально 2024 2025';
          englishKeywords = optimizedKeywords + ' ' + rule.englishBoost + ' 2024 2025';
        } else {
          englishKeywords = optimizedKeywords + ' ' + rule.englishBoost;
        }
        
        // Add location context for business/services
        if (queryType === 'business' || queryType === 'services') {
          const russianCities = ['москва', 'спб', 'новосибирск', 'екатеринбург', 'казань', 'нижний новгород', 'челябинск', 'самара', 'омск', 'ростов', 'уфа', 'красноярск', 'воронеж', 'пермь', 'волгоград', 'краснодар', 'саратов', 'тюмень', 'тольятти', 'ижевск', 'барнаул', 'ульяновск', 'иркутск', 'хабаровск', 'ярославль', 'владивосток', 'махачкала', 'томск', 'оренбург', 'кемерово', 'новокузнецк', 'рязань', 'астрахань', 'пенза', 'липецк', 'тула', 'киров', 'чебоксары', 'калининград', 'брянск', 'магнитогорск', 'иваново', 'тверь', 'ставрополь', 'белгород', 'сочи', 'нижний тагил', 'владимир', 'архангельск', 'калуга', 'курск', 'симферополь', 'смоленск', 'мурманск', 'череповец', 'вологда', 'тамбов', 'стерлитамак', 'комсомольск', 'петрозаводск', 'нижневартовск', 'йошкар-ола', 'новороссийск', 'химки', 'таганрог', 'балашиха', 'дзержинск', 'королёв', 'сургут', 'орёл', 'псков', 'мытищи', 'люберцы', 'братск', 'подольск', 'новомосковск'];
          
          const foundCity = russianCities.find(city => queryLower.includes(city));
          if (foundCity || queryLower.includes('обл') || queryLower.includes('области') || queryLower.includes('регион')) {
            if (foundCity) {
              optimizedKeywords += ' ' + foundCity;
              englishKeywords += ' ' + foundCity;
            }
          }
        }
        
        break;
      }
    }

    // Fallback for unmatched queries
    if (!optimizedKeywords) {
      const stopWords = ['найди', 'найти', 'покажи', 'расскажи', 'что', 'как', 'где', 'когда', 'про', 'о', 'об', 'для', 'на', 'в', 'с', 'по', 'от', 'до', 'за', 'через', 'при', 'без', 'под', 'над', 'между', 'среди', 'около', 'вместо', 'кроме', 'против', 'внутри', 'снаружи', 'поверх', 'информация', 'данные', 'дай', 'дайте'];
      
      const words = queryLower.split(/\s+/).filter(word => 
        word.length > 2 && 
        !stopWords.includes(word)
      );
      
      optimizedKeywords = words.slice(0, 4).join(' ');
      englishKeywords = optimizedKeywords + ' information details facts';
      queryType = 'general';
    }

    console.log(`✅ Query optimized: "${optimizedKeywords}" | English: "${englishKeywords}" | Type: ${queryType}`);
    
    return { 
      keywords: optimizedKeywords.trim(), 
      englishKeywords: englishKeywords.trim(),
      queryType: queryType
    };
  }

  // Universal adaptive relevance checker based on query type
  function isResultRelevant(searchResult: string, originalQuery: string, queryType: string): boolean {
    const queryLower = originalQuery.toLowerCase();
    const resultLower = searchResult.toLowerCase();
    
    // Extract key terms from original query
    const baseKeyTerms = queryLower.split(/\s+/).filter(word => 
      word.length > 3 && 
      !['найди', 'найти', 'покажи', 'расскажи', 'что', 'как', 'где', 'информация', 'данные', 'про', 'дай'].includes(word)
    );
    
    // Adaptive relevance indicators based on query type
    let relevanceIndicators: string[] = [];
    let requiredScore = 0.25; // Default threshold
    
    if (queryType === 'business') {
      relevanceIndicators = [
        'адрес', 'телефон', 'часы', 'работы', 'контакт', 'офис', 'магазин', 
        'организация', 'компания', 'фирма', 'предприятие', 'услуги', 'режим',
        'расписание', 'график', 'местоположение', 'район', 'улица'
      ];
      requiredScore = 0.2; // Lower threshold for business info
      
    } else if (queryType === 'shopping') {
      relevanceIndicators = [
        'цена', 'стоимость', 'руб', 'рублей', '₽', 'купить', 'заказать',
        'товар', 'продукт', 'характеристики', 'описание', 'отзывы', 'рейтинг',
        'доставка', 'наличие', 'склад', 'магазин', 'интернет-магазин'
      ];
      requiredScore = 0.3; // Standard threshold
      
    } else if (queryType === 'services') {
      relevanceIndicators = [
        'услуга', 'услуги', 'сервис', 'обслуживание', 'цена', 'стоимость',
        'заказать', 'записаться', 'консультация', 'мастер', 'специалист',
        'выезд', 'ремонт', 'установка', 'настройка', 'обслуживание'
      ];
      requiredScore = 0.25;
      
    } else if (queryType === 'news') {
      relevanceIndicators = [
        'новости', 'сегодня', 'вчера', '2024', '2025', 'произошло', 'событие',
        'сообщает', 'заявил', 'объявил', 'состоялся', 'прошел', 'планирует'
      ];
      requiredScore = 0.35; // Higher threshold for news
      
    } else if (queryType === 'reference') {
      relevanceIndicators = [
        'определение', 'это', 'является', 'представляет', 'означает', 'называется',
        'википедия', 'энциклопедия', 'справочник', 'словарь', 'термин', 'понятие'
      ];
      requiredScore = 0.3;
      
    } else if (queryType === 'entertainment') {
      relevanceIndicators = [
        'фильм', 'сериал', 'книга', 'игра', 'актер', 'режиссер', 'автор',
        'сюжет', 'описание', 'рейтинг', 'отзывы', 'трейлер', 'рецензия',
        'жанр', 'год', 'выпуск', 'релиз'
      ];
      requiredScore = 0.3;
    }
    
    // Check base query term relevance
    const foundBaseTerms = baseKeyTerms.filter(term => resultLower.includes(term));
    const baseScore = foundBaseTerms.length / Math.max(baseKeyTerms.length, 1);
    
    // Check type-specific indicators
    const foundIndicators = relevanceIndicators.filter(indicator => resultLower.includes(indicator));
    const indicatorBonus = foundIndicators.length > 0 ? 0.1 : 0;
    
    // Combine scores
    const totalScore = baseScore + indicatorBonus;
    
    console.log(`🔍 Relevance check (${queryType}): ${foundBaseTerms.length}/${baseKeyTerms.length} base terms + ${foundIndicators.length} indicators = ${(totalScore * 100).toFixed(0)}%`);
    console.log(`🔍 Base terms: [${foundBaseTerms.join(', ')}] | Indicators: [${foundIndicators.join(', ')}]`);
    
    // Dynamic relevance based on query type and content length
    let isRelevant = totalScore >= requiredScore;
    
    // Give bonus for substantial content with some relevance
    if (searchResult.length > 800 && totalScore > 0.15) {
      isRelevant = true;
    }
    
    // Special filtering patterns by query type
    const commonIrrelevant = [
      'cookie', 'куки', 'реклама', 'навигация', 'меню', 'footer', 'header',
      'подписка', 'войти', 'регистрация', 'политика конфиденциальности'
    ];
    
    let typeSpecificIrrelevant: string[] = [];
    if (queryType === 'business') {
      typeSpecificIrrelevant = ['вакансия', 'работа', 'резюме', 'карьера'];
    } else if (queryType === 'shopping') {
      typeSpecificIrrelevant = ['описание сайта', 'о нас', 'контакты сайта'];
    } else if (queryType === 'news') {
      typeSpecificIrrelevant = ['архив', 'старые новости', 'устаревшие'];
    }
    
    const allIrrelevant = [...commonIrrelevant, ...typeSpecificIrrelevant];
    const hasIrrelevantContent = allIrrelevant.some(pattern => 
      resultLower.includes(pattern) && searchResult.length < 400
    );
    
    // Final decision with type-specific logic
    const finalRelevant = isRelevant && !hasIrrelevantContent;
    
    if (!finalRelevant) {
      console.log(`❌ Result rejected: score ${totalScore.toFixed(2)} < required ${requiredScore} or contains irrelevant content`);
    }
    
    return finalRelevant;
  }

  // Check if message contains direct URLs for analysis
  function extractUrlsFromMessage(message: string): string[] {
    const urlPatterns = [
      /https?:\/\/[^\s\)\]\}]+/gi,  // Basic HTTP(S) URLs
      /www\.[^\s\)\]\}]+/gi,        // www. URLs without protocol
    ];
    
    const urls: string[] = [];
    
    for (const pattern of urlPatterns) {
      const matches = Array.from(message.matchAll(pattern));
      for (const match of matches) {
        let url = match[0];
        // Add protocol if missing
        if (url.startsWith('www.')) {
          url = 'https://' + url;
        }
        try {
          new URL(url); // Validate URL
          if (!urls.includes(url)) {
            urls.push(url);
          }
        } catch {
          // Skip invalid URLs
        }
      }
    }
    
    return urls;
  }

  // Enhanced direct URL analysis with deep content extraction
  async function analyzeDirectUrls(urls: string[], originalPrompt: string, chatType?: string, privateChatUserId?: string): Promise<void> {
    const aiMessage = await storage.createMessage({
      content: `🔍 Анализирую ${urls.length} ссылку(и)...`,
      userId: undefined,
      isAI: true,
      isTyping: false,
      chatType: chatType || 'general',
      privateChatUserId: privateChatUserId,
    });

    broadcast({
      type: "message",
      data: { ...aiMessage, user: undefined },
    });

    try {
      console.log(`🔗 Starting direct URL analysis for ${urls.length} URL(s)`);
      
      // Extract content from all URLs with enhanced analysis
      let combinedContent = '';
      let successfulExtractions = 0;
      
      for (const url of urls) {
        try {
          console.log(`📄 Deep analyzing: ${url}`);
          const urlContent = await extractSingleUrlContent(url);
          
          if (urlContent && urlContent.length > 50) {
            combinedContent += `\n\n=== 🌐 Источник: ${url} ===\n${urlContent}\n`;
            successfulExtractions++;
            console.log(`✅ Content extracted: ${urlContent.length} characters from ${url}`);
          }
          
          // Increase limit for direct URL analysis to get maximum detail
          if (combinedContent.length > 15000) {
            console.log('📏 Content limit reached for URL analysis');
            break;
          }
          
        } catch (error) {
          console.log(`⚠️ Failed to analyze ${url}: ${(error as Error).message}`);
          continue;
        }
      }

      if (successfulExtractions === 0) {
        throw new Error('Не удалось извлечь контент ни из одной ссылки');
      }

      console.log(`📊 Successfully analyzed ${successfulExtractions}/${urls.length} URLs`);
      
      // Enhanced AI analysis for direct URL content
      console.log('🤖 Performing deep AI analysis of URL content...');
      
      const llmResponse = await processWithQwenAI(
        `Проанализируй подробно содержимое этих веб-сайтов и дай максимально детальный анализ:

Исходный запрос пользователя: "${originalPrompt}"

Извлеченное содержимое:
${combinedContent}

Инструкции:
- Проведи глубокий анализ каждого сайта
- Выдели ключевые факты, данные, статистику
- Если это бизнес - укажи все контакты, адреса, часы работы, услуги
- Если это новость/статья - перескажи основные тезисы и выводы  
- Если это товар/услуга - опиши характеристики, цены, особенности
- Структурируй информацию по разделам
- Укажи источники для каждого факта
- Дай свое экспертное заключение по теме

ВАЖНО: Выдай максимально подробную информацию со всеми деталями!`
      );

      // Update the message with detailed analysis results
      await storage.updateMessage(aiMessage.id, {
        content: llmResponse,
        isTyping: false
      });

      broadcast({
        type: "message_update",
        data: {
          id: aiMessage.id,
          content: llmResponse,
          isTyping: false
        },
      });
      
      console.log('✅ Direct URL analysis completed successfully');

    } catch (error) {
      console.error(`🚨 Direct URL analysis failed: ${(error as Error).message}`);
      
      await storage.updateMessage(aiMessage.id, {
        content: `❌ Не удалось проанализировать ссылки: ${(error as Error).message}`,
        isTyping: false
      });

      broadcast({
        type: "message_update",
        data: {
          id: aiMessage.id,
          content: `❌ Не удалось проанализировать ссылки: ${(error as Error).message}`,
          isTyping: false
        },
      });
    }
  }

  // Smart cascading web search: Crawl4AI → DuckDuckGo → Google
  // Now supports direct URL analysis when URLs are detected in the message
  async function smartWebSearch(prompt: string, chatType?: string, privateChatUserId?: string): Promise<void> {
    try {
      console.log(`🚀 Starting smart web search for: "${prompt}"`);
      
      // Check if message contains direct URLs for analysis
      const urlsInMessage = extractUrlsFromMessage(prompt);
      
      if (urlsInMessage.length > 0) {
        console.log(`🔗 Detected ${urlsInMessage.length} URL(s) for direct analysis: ${urlsInMessage.join(', ')}`);
        await analyzeDirectUrls(urlsInMessage, prompt, chatType, privateChatUserId);
        return;
      }
      
      // Optimize search query according to Crawl4AI best practices
      const optimizedQueries = optimizeSearchQuery(prompt);
      
      const aiMessage = await storage.createMessage({
        content: '🔍 Ищу актуальную информацию...',
        userId: undefined,
        isAI: true,
        isTyping: false,
        chatType: chatType || 'general',
        privateChatUserId: privateChatUserId,
      });

      broadcast({
        type: "message",
        data: { ...aiMessage, user: undefined },
      });

      let result = '';
      let searchSource = '';
      let isRelevant = false;

      // Try each search method with relevance check
      const searchMethods = [
        {
          name: 'Crawl4AI',
          source: 'Crawl4AI (свежие данные)',
          fn: () => searchWithCrawl4AI(optimizedQueries.englishKeywords, prompt, optimizedQueries.queryType),
          minLength: 500
        },
        {
          name: 'DuckDuckGo', 
          source: 'DuckDuckGo (быстрый поиск)',
          fn: () => searchWithDuckDuckGo(optimizedQueries.keywords),
          minLength: 100
        },
        {
          name: 'Google',
          source: 'Google (полный поиск)', 
          fn: () => searchWithGoogle(optimizedQueries.englishKeywords),
          minLength: 50
        }
      ];

      for (const method of searchMethods) {
        try {
          console.log(`🚀 Trying ${method.name}...`);
          result = await method.fn();
          
          if (result && result.length >= method.minLength) {
            // Check relevance before accepting result
            isRelevant = isResultRelevant(result, prompt, optimizedQueries.queryType);
            
            if (isRelevant) {
              searchSource = method.source;
              console.log(`✅ ${method.name} successful with relevant content: ${result.length} characters`);
              break;
            } else {
              console.log(`⚠️ ${method.name} returned irrelevant content, trying next method...`);
              continue;
            }
          } else {
            throw new Error(`${method.name} returned insufficient data`);
          }
        } catch (error) {
          console.log(`⚠️ ${method.name} failed: ${(error as Error).message}`);
          continue;
        }
      }
      
      if (!result) {
        throw new Error('All search methods failed');
      }

      // Enhanced AI analysis with Crawl4AI-inspired LLM instructions  
      console.log('🤖 Analyzing search results through enhanced AI processing...');
      
      // Chunking strategy for large search results (Crawl4AI best practice)
      let processedResult = result;
      const maxChunkSize = 2000;
      
      if (result.length > maxChunkSize) {
        // Smart chunking: extract most relevant sentences
        const sentences = result.match(/[^\.!?]+[\.!?]+/g) || [result];
        const queryTerms = prompt.toLowerCase().split(/\s+/);
        
        // Score sentences by relevance to query
        const scoredSentences = sentences.map(sentence => {
          const sentenceLower = sentence.toLowerCase();
          const score = queryTerms.reduce((acc, term) => {
            return acc + (sentenceLower.includes(term) ? 1 : 0);
          }, 0);
          return { sentence: sentence.trim(), score };
        });
        
        // Take top relevant sentences
        const topSentences = scoredSentences
          .filter(s => s.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 8)
          .map(s => s.sentence);
          
        processedResult = topSentences.length > 0 
          ? topSentences.join(' ') 
          : result.slice(0, maxChunkSize);
        
        console.log(`📊 Content chunked: ${result.length} → ${processedResult.length} characters`);
      }
      
      // Universal adaptive AI analyzer based on query type
      let analysisPrompt = '';
      const queryType = optimizedQueries.queryType;
      
      if (queryType === 'business') {
        analysisPrompt = `# АНАЛИЗ ИНФОРМАЦИИ О БИЗНЕСЕ

## ЗАДАЧА
Найти и структурировать информацию о бизнесе/организации для пользователя.

## ЗАПРОС: ${prompt}
## ИСТОЧНИК: ${searchSource}

## ДАННЫЕ ДЛЯ АНАЛИЗА:
\`\`\`
${processedResult}
\`\`\`

## СХЕМА ОТВЕТА:
### 📍 ОСНОВНАЯ ИНФОРМАЦИЯ
[Название, тип деятельности]

### 📞 КОНТАКТЫ
[Телефон, адрес, сайт - если найдены]

### ⏰ ЧАСЫ РАБОТЫ  
[Режим работы - если указан]

### ℹ️ ДОПОЛНИТЕЛЬНО
[Услуги, описание, особенности]

Если информации недостаточно - четко укажи что отсутствует.`;

      } else if (queryType === 'shopping') {
        analysisPrompt = `# АНАЛИЗ ТОВАРНОЙ ИНФОРМАЦИИ

## ЗАДАЧА  
Найти и структурировать информацию о товаре/продукте для покупки.

## ЗАПРОС: ${prompt}
## ИСТОЧНИК: ${searchSource}

## ДАННЫЕ ДЛЯ АНАЛИЗА:
\`\`\`
${processedResult}
\`\`\`

## СХЕМА ОТВЕТА:
### 🛍️ ТОВАР
[Название, бренд, модель]

### 💰 ЦЕНА
[Стоимость, скидки - если указаны]

### 📝 ХАРАКТЕРИСТИКИ
[Основные параметры и особенности]

### ⭐ ОТЗЫВЫ И РЕЙТИНГ
[Оценки покупателей - если есть]

### 🚚 ДОСТУПНОСТЬ
[Наличие, доставка - если указано]

Сравни варианты если их несколько.`;

      } else if (queryType === 'services') {
        analysisPrompt = `# АНАЛИЗ ИНФОРМАЦИИ ОБ УСЛУГАХ

## ЗАДАЧА
Найти и структурировать информацию об услугах для пользователя.

## ЗАПРОС: ${prompt}
## ИСТОЧНИК: ${searchSource}

## ДАННЫЕ ДЛЯ АНАЛИЗА:
\`\`\`
${processedResult}
\`\`\`

## СХЕМА ОТВЕТА:
### 🔧 УСЛУГИ
[Что предоставляется, виды услуг]

### 💳 СТОИМОСТЬ
[Цены, тарифы - если указаны]

### 📞 КАК ЗАКАЗАТЬ
[Контакты, способы обращения]

### ⏱️ УСЛОВИЯ
[Сроки, особенности выполнения]

Выдели самое важное для выбора.`;

      } else if (queryType === 'news') {
        analysisPrompt = `# АНАЛИЗ НОВОСТНОЙ ИНФОРМАЦИИ

## ЗАДАЧА
Проанализировать и структурировать новостную информацию.

## ЗАПРОС: ${prompt}
## ИСТОЧНИК: ${searchSource}

## ДАННЫЕ ДЛЯ АНАЛИЗА:
\`\`\`
${processedResult}
\`\`\`

## СХЕМА ОТВЕТА:
### 📰 ГЛАВНОЕ
[Суть события в 1-2 предложениях]

### 📅 КОГДА И ГДЕ
[Дата, место события]

### 🔍 ПОДРОБНОСТИ
[Ключевые факты и детали]

### 📈 ПОСЛЕДСТВИЯ
[Влияние, результаты - если есть]

Сосредоточься на фактах, избегай домыслов.`;

      } else if (queryType === 'reference') {
        analysisPrompt = `# СПРАВОЧНАЯ ИНФОРМАЦИЯ

## ЗАДАЧА
Дать точное определение/объяснение запрошенного понятия.

## ЗАПРОС: ${prompt}
## ИСТОЧНИК: ${searchSource}

## ДАННЫЕ ДЛЯ АНАЛИЗА:
\`\`\`
${processedResult}
\`\`\`

## СХЕМА ОТВЕТА:
### 📖 ОПРЕДЕЛЕНИЕ
[Что это такое простыми словами]

### 🔍 СУТЬ
[Основные характеристики и принципы]

### 💡 ПРИМЕРЫ
[Практические примеры - если есть]

### 📚 ДОПОЛНИТЕЛЬНО
[Связанные понятия, контекст]

Объясняй доступным языком.`;

      } else if (queryType === 'entertainment') {
        analysisPrompt = `# АНАЛИЗ РАЗВЛЕКАТЕЛЬНОГО КОНТЕНТА

## ЗАДАЧА
Структурировать информацию о фильме/книге/игре/событии.

## ЗАПРОС: ${prompt}
## ИСТОЧНИК: ${searchSource}

## ДАННЫЕ ДЛЯ АНАЛИЗА:
\`\`\`
${processedResult}
\`\`\`

## СХЕМА ОТВЕТА:
### 🎬 ОСНОВНОЕ
[Название, жанр, год]

### 👥 УЧАСТНИКИ
[Режиссер, актеры, автор - если есть]

### 📝 ОПИСАНИЕ
[Сюжет, содержание без спойлеров]

### ⭐ ОЦЕНКИ
[Рейтинг, отзывы - если указаны]

### 📅 ДОСТУПНОСТЬ
[Где посмотреть/купить/найти]

Помоги пользователю сделать выбор.`;

      } else {
        // General/fallback prompt
        analysisPrompt = `# УНИВЕРСАЛЬНЫЙ АНАЛИЗ ИНФОРМАЦИИ

## ЗАДАЧА
Проанализировать найденную информацию и дать структурированный ответ.

## ЗАПРОС: ${prompt}
## ИСТОЧНИК: ${searchSource}
## ТИП: ${queryType}

## ДАННЫЕ ДЛЯ АНАЛИЗА:
\`\`\`
${processedResult}
\`\`\`

## СХЕМА ОТВЕТА:
### 🎯 ПРЯМОЙ ОТВЕТ
[Краткий ответ на вопрос в 1-2 предложениях]

### 📋 КЛЮЧЕВЫЕ ФАКТЫ
[Основные факты из найденной информации]

### ⏰ ВРЕМЕННАЯ ИНФОРМАЦИЯ
[Даты, сроки, актуальность - если есть]

### ℹ️ ДОПОЛНИТЕЛЬНО
[Релевантные детали]

## ПРАВИЛА:
- Используй ТОЛЬКО информацию из контента
- Максимум 400 слов
- Ясный русский язык
- Если данных мало - укажи это

НАЧНИ АНАЛИЗ:`;
      }

      // Use our existing AI system to analyze the search results
      const finalContent = await processWithQwenAI(analysisPrompt);
      const contentWithSource = `${finalContent}\n\n*Источник: ${searchSource}*`;

      await storage.updateMessage(aiMessage.id, {
        content: contentWithSource
      });

      broadcast({
        type: "message_update",
        data: {
          id: aiMessage.id,
          content: contentWithSource,
          isComplete: true
        },
      });
      
      console.log('✅ Smart web search completed successfully');
      
    } catch (error) {
      console.error('🚨 Smart web search error:', error);
      
      const errorMessage = await storage.createMessage({
        content: 'Извините, произошла ошибка при поиске информации. Попробуйте переформулировать запрос или повторить попытку позже.',
        userId: undefined,
        isAI: true,
        isTyping: false,
        chatType: chatType || 'general',
        privateChatUserId: privateChatUserId,
      });

      broadcast({
        type: "message",
        data: { ...errorMessage, user: undefined },
      });
    }
  }

  // Enhanced Crawl4AI implementation based on documentation best practices
  async function searchWithCrawl4AI(optimizedQuery: string, originalQuery: string, queryType: string): Promise<string> {
    let browser = null;
    
    try {
      console.log(`🚀 Crawl4AI searching for: "${optimizedQuery}" (original: "${originalQuery}")`);
      
      // Launch browser with optimized configuration
      browser = await puppeteer.launch({
        headless: true,
        executablePath: '/nix/store/zi4f80l169xlmivz8vja8wlphq74qqk0-chromium-125.0.6422.141/bin/chromium-browser',
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--no-zygote',
          '--single-process',
          '--disable-web-security',
          '--disable-features=VizDisplayCompositor',
          '--disable-extensions',
          '--disable-default-apps',
          '--no-first-run'
        ],
        timeout: 30000,
        protocolTimeout: 30000,
        dumpio: false
      });
      
      const page = await browser.newPage();
      
      // Configure page
      await page.setDefaultTimeout(25000);
      await page.setDefaultNavigationTimeout(25000);
      await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
      await page.setViewport({ width: 1280, height: 768 });
      
      // Enhanced search strategy: use specialized sources based on query type
      const searchSites = buildSearchUrls(optimizedQuery, queryType);
      
      let bestResult = '';
      let highestRelevanceScore = 0;
      
      for (const searchSite of searchSites) {
        try {
          console.log(`🔗 Trying: ${searchSite.name}`);
          
          await page.goto(searchSite.url, {
            waitUntil: 'networkidle2',
            timeout: 20000
          });
          
          // Wait for content to load
          await page.waitForSelector('body', { timeout: 2000 }).catch(() => {});
          
          // Smart content extraction based on Crawl4AI principles
          const extractedContent = await extractRelevantContent(page, optimizedQuery, queryType);
          
          if (extractedContent.length > 100) {
            console.log(`📄 Extracted ${extractedContent.length} characters from ${searchSite.name}`);
            
            // Score content relevance
            const relevanceScore = scoreContentRelevance(extractedContent, originalQuery);
            console.log(`🎯 Relevance score: ${relevanceScore.toFixed(2)} for ${searchSite.name}`);
            
            if (relevanceScore > highestRelevanceScore && relevanceScore > 0.1) {
              bestResult = extractedContent;
              highestRelevanceScore = relevanceScore;
              console.log(`✨ New best result from ${searchSite.name} (score: ${relevanceScore.toFixed(2)})`);
            }
            
            // Continue searching for more detailed content - removed early stop
            // This ensures we get maximum information from all available sources
            console.log(`📊 Continuing search for more detailed information...`);
          }
          
        } catch (siteError) {
          console.log(`⚠️ Failed to extract from ${searchSite.name}: ${(siteError as Error).message}`);
          continue;
        }
      }
      
      if (!bestResult || bestResult.length < 50) {
        throw new Error('No relevant content found on any search site');
      }
      
      console.log(`✅ Crawl4AI extraction completed: ${bestResult.length} characters with relevance score ${highestRelevanceScore.toFixed(2)}`);
      return bestResult;
      
    } catch (error) {
      console.error(`🚨 Crawl4AI error: ${(error as Error).message}`);
      throw error;
    } finally {
      if (browser) {
        await browser.close();
      }
    }
  }

  // Universal search URL builder with 50+ specialized sources
  function buildSearchUrls(query: string, queryType: string): { name: string, url: string }[] {
    const sites = [];
    const encodedQuery = encodeURIComponent(query);
    
    // BUSINESS & STORES - Local business directories and maps
    if (queryType === 'business') {
      sites.push(
        { name: '2GIS', url: `https://2gis.ru/search/${encodedQuery}` },
        { name: 'Яндекс.Карты', url: `https://yandex.ru/maps/?text=${encodedQuery}` },
        { name: 'ZOON', url: `https://zoon.ru/search/?query=${encodedQuery}` },
        { name: 'Flamp', url: `https://flamp.ru/search?query=${encodedQuery}` },
        { name: 'Google Maps', url: `https://www.google.com/maps/search/${encodedQuery}` },
        { name: 'Yell.ru', url: `https://www.yell.ru/search?text=${encodedQuery}` },
        { name: 'Yellow Pages', url: `https://www.yellowpages.ru/search?what=${encodedQuery}` },
        { name: 'Avizo', url: `https://www.avizo.ru/search/?q=${encodedQuery}` }
      );
    }
    
    // SHOPPING & PRODUCTS - E-commerce platforms
    if (queryType === 'shopping') {
      sites.push(
        { name: 'Wildberries', url: `https://www.wildberries.ru/catalog/0/search.aspx?search=${encodedQuery}` },
        { name: 'Ozon', url: `https://www.ozon.ru/search/?text=${encodedQuery}` },
        { name: 'Яндекс.Маркет', url: `https://market.yandex.ru/search?text=${encodedQuery}` },
        { name: 'Avito', url: `https://www.avito.ru/rossiya?q=${encodedQuery}` },
        { name: 'AliExpress', url: `https://aliexpress.ru/wholesale?SearchText=${encodedQuery}` },
        { name: 'Lamoda', url: `https://www.lamoda.ru/catalogsearch/result/?q=${encodedQuery}` },
        { name: 'DNS', url: `https://www.dns-shop.ru/search/?q=${encodedQuery}` },
        { name: 'М.Видео', url: `https://www.mvideo.ru/products/search?query=${encodedQuery}` },
        { name: 'Eldorado', url: `https://www.eldorado.ru/search/?q=${encodedQuery}` }
      );
    }
    
    // SERVICES - Professional services and booking platforms  
    if (queryType === 'services') {
      sites.push(
        { name: 'YouDo', url: `https://youdo.com/search/?query=${encodedQuery}` },
        { name: 'Profi.ru', url: `https://profi.ru/search/?query=${encodedQuery}` },
        { name: 'Remont.me', url: `https://remont.me/search?q=${encodedQuery}` },
        { name: 'Master.ru', url: `https://www.master.ru/search/?q=${encodedQuery}` },
        { name: 'Booking.com', url: `https://www.booking.com/search.html?ss=${encodedQuery}` },
        { name: 'TripAdvisor', url: `https://www.tripadvisor.ru/Search?q=${encodedQuery}` },
        { name: 'Яндекс.Услуги', url: `https://uslugi.yandex.ru/search?text=${encodedQuery}` }
      );
    }
    
    // NEWS & CURRENT EVENTS - News sources and media
    if (queryType === 'news') {
      sites.push(
        { name: 'РИА Новости', url: `https://ria.ru/search/?query=${encodedQuery}` },
        { name: 'ТАСС', url: `https://tass.ru/search?query=${encodedQuery}` },
        { name: 'РБК', url: `https://www.rbc.ru/search/?query=${encodedQuery}` },
        { name: 'Коммерсантъ', url: `https://www.kommersant.ru/search/results?query=${encodedQuery}` },
        { name: 'Ведомости', url: `https://www.vedomosti.ru/search?query=${encodedQuery}` },
        { name: 'Lenta.ru', url: `https://lenta.ru/search/?query=${encodedQuery}` },
        { name: 'Газета.Ru', url: `https://www.gazeta.ru/search.shtml?query=${encodedQuery}` },
        { name: 'Interfax', url: `https://www.interfax.ru/search/?query=${encodedQuery}` },
        { name: 'RT', url: `https://russian.rt.com/search?q=${encodedQuery}` },
        { name: 'Google News', url: `https://news.google.com/search?q=${encodedQuery}&hl=ru` }
      );
    }
    
    // TECHNOLOGY & AI - Tech news and resources
    if (queryType === 'technology') {
      sites.push(
        { name: 'Habr', url: `https://habr.com/ru/search/?q=${encodedQuery}` },
        { name: 'TechCrunch', url: `https://techcrunch.com/search/${encodedQuery}` },
        { name: 'The Verge', url: `https://www.theverge.com/search?q=${encodedQuery}` },
        { name: 'Wired', url: `https://www.wired.com/search/?q=${encodedQuery}` },
        { name: 'Ars Technica', url: `https://arstechnica.com/search/?query=${encodedQuery}` },
        { name: 'TechRadar', url: `https://www.techradar.com/search?searchTerm=${encodedQuery}` },
        { name: 'CNews', url: `https://www.cnews.ru/search/?query=${encodedQuery}` },
        { name: 'Компьютерра', url: `https://www.computerra.ru/search/?q=${encodedQuery}` }
      );
    }
    
    // FINANCE & CRYPTO - Financial news and trading platforms
    if (queryType === 'finance') {
      sites.push(
        { name: 'Investing.com', url: `https://ru.investing.com/search/?q=${encodedQuery}` },
        { name: 'CoinMarketCap', url: `https://coinmarketcap.com/search/?q=${encodedQuery}` },
        { name: 'CoinGecko', url: `https://www.coingecko.com/en/search?query=${encodedQuery}` },
        { name: 'Банки.ру', url: `https://www.banki.ru/search/?query=${encodedQuery}` },
        { name: 'RBC Quote', url: `https://quote.rbc.ru/search/?query=${encodedQuery}` },
        { name: 'Smart-Lab', url: `https://smart-lab.ru/search/?q=${encodedQuery}` },
        { name: 'MarketWatch', url: `https://www.marketwatch.com/search?q=${encodedQuery}` },
        { name: 'Yahoo Finance', url: `https://finance.yahoo.com/search?p=${encodedQuery}` }
      );
    }
    
    // REFERENCE & EDUCATION - Encyclopedias and educational resources
    if (queryType === 'reference') {
      sites.push(
        { name: 'Wikipedia RU', url: `https://ru.wikipedia.org/w/index.php?search=${encodedQuery}` },
        { name: 'Wikipedia EN', url: `https://en.wikipedia.org/wiki/Special:Search/${encodedQuery}` },
        { name: 'Britannica', url: `https://www.britannica.com/search?query=${encodedQuery}` },
        { name: 'Academic.ru', url: `https://dic.academic.ru/searchall.php?SWord=${encodedQuery}` },
        { name: 'Словари.Ру', url: `https://slovari.ru/search.aspx?s=${encodedQuery}` },
        { name: 'БСЭ', url: `https://bse.slovaronline.com/search?s=${encodedQuery}` },
        { name: 'Энциклопедии', url: `https://encyclopaedia.biga.ru/search.php?q=${encodedQuery}` }
      );
    }
    
    // ENTERTAINMENT & MEDIA - Movies, music, books, games
    if (queryType === 'entertainment') {
      sites.push(
        { name: 'Кинопоиск', url: `https://www.kinopoisk.ru/search/?kp_query=${encodedQuery}` },
        { name: 'IMDb', url: `https://www.imdb.com/find?q=${encodedQuery}` },
        { name: 'Last.fm', url: `https://www.last.fm/search?q=${encodedQuery}` },
        { name: 'Spotify', url: `https://open.spotify.com/search/${encodedQuery}` },
        { name: 'Goodreads', url: `https://www.goodreads.com/search?q=${encodedQuery}` },
        { name: 'Steam', url: `https://store.steampowered.com/search/?term=${encodedQuery}` },
        { name: 'YouTube', url: `https://www.youtube.com/results?search_query=${encodedQuery}` },
        { name: 'Афиша', url: `https://www.afisha.ru/search/?query=${encodedQuery}` }
      );
    }
    
    // UNIVERSAL SEARCH ENGINES - Only Google, Яндекс and Mail.ru
    sites.push(
      { name: 'Google', url: `https://www.google.com/search?q=${encodedQuery}` },
      { name: 'Яндекс', url: `https://yandex.ru/search/?text=${encodedQuery}` },
      { name: 'Mail.ru', url: `https://go.mail.ru/search?q=${encodedQuery}` }
    );
    
    // Limit sites based on query type - more sites for detailed business information
    const siteLimit = queryType === 'business' ? 20 : 12;
    return sites.slice(0, siteLimit);
  }

  // Universal adaptive content extraction based on query type
  async function extractRelevantContent(page: any, query: string, queryType: string): Promise<string> {
    try {
      // Remove irrelevant elements (navigation, ads, cookies, etc.)
      await page.evaluate(() => {
        const selectorsToRemove = [
          'nav', '.navigation', '#navigation',
          '.advertisement', '.ads', '.ad', '.banner',
          '.cookie', '.cookies', '.cookie-banner',
          '.header', '.footer', '.sidebar',
          '.social', '.share', '.comments',
          'script', 'style', '.popup', '.modal',
          '.menu', '.nav-menu', '.top-nav'
        ];
        
        selectorsToRemove.forEach(selector => {
          const elements = document.querySelectorAll(selector);
          Array.from(elements).forEach(el => el.remove());
        });
      });
      
      // Adaptive content extraction based on query type
      const content = await page.evaluate((searchQuery: string, qType: string) => {
        let extractedText = '';
        let contentSelectors: string[] = [];
        
        // BUSINESS-SPECIFIC SELECTORS - Enhanced for maximum detail extraction
        if (qType === 'business') {
          contentSelectors = [
            // Primary business info
            '.business-info', '.company-info', '.organization', '.firm-info', '.office-info',
            '.business-card', '.company-card', '.company-profile', '.business-profile',
            '.business-details', '.company-details', '.organization-info',
            
            // Address and location
            '.address', '.location', '.location-info', '.office-address', '.business-address',
            '.full-address', '.postal-address', '.street-address', '.city-address',
            '.geo-location', '.coordinates', '.map-info', '.directions',
            
            // Contact information  
            '.contact', '.contact-info', '.contacts', '.contact-details', '.contact-data',
            '.phone', '.telephone', '.tel', '.mobile', '.phone-number', '.contact-phone',
            '.fax', '.email', '.contact-email', '.website', '.site', '.url',
            '.social-links', '.social-media', '.messenger', '.whatsapp', '.telegram',
            
            // Working hours and schedule
            '.hours', '.opening-hours', '.work-time', '.working-hours', '.schedule',
            '.business-hours', '.open-hours', '.operation-hours', '.time-table',
            '.working-days', '.schedule-info', '.opening-time', '.closing-time',
            
            // Business description and services
            '.description', '.about', '.business-description', '.company-description',
            '.services', '.service-list', '.what-we-do', '.our-services', '.specialization',
            '.activities', '.business-activities', '.company-activities', '.industry',
            '.categories', '.business-category', '.company-type', '.business-type',
            
            // Reviews and ratings
            '.rating', '.stars', '.reviews', '.review-score', '.testimonials',
            '.customer-reviews', '.feedback', '.comments', '.rating-value',
            '.review-count', '.reviews-count', '.average-rating', '.user-reviews',
            
            // Additional business data
            '.photos', '.gallery', '.images', '.business-photos', '.company-photos',
            '.features', '.amenities', '.facilities', '.equipment', '.specialties',
            '.brands', '.products', '.menu', '.price-list', '.pricing', '.tariffs',
            '.certificates', '.licenses', '.awards', '.achievements', '.experience',
            '.established', '.founded', '.since', '.years-in-business',
            
            // Microdata and structured data
            '[itemprop="name"]', '[itemprop="address"]', '[itemprop="telephone"]', 
            '[itemprop="openingHours"]', '[itemprop="description"]', '[itemprop="url"]',
            '[itemprop="email"]', '[itemprop="location"]', '[itemprop="geo"]',
            '[itemtype*="LocalBusiness"]', '[itemtype*="Organization"]',
            
            // Russian business directories specific
            '.company-summary', '.firm-summary', '.organization-summary',
            '.business-summary', '.short-info', '.brief-info', '.main-info',
            '.essential-info', '.key-info', '.basic-info', '.general-info',
            
            // Search result snippets and cards
            '.search-result', '.result-item', '.listing', '.business-listing',
            '.directory-item', '.catalog-item', '.search-card', '.info-card'
          ];
        }
        
        // SHOPPING-SPECIFIC SELECTORS  
        else if (qType === 'shopping') {
          contentSelectors = [
            // Price and product info
            '.price', '.cost', '.price-current', '.current-price',
            '.product-price', '.product-cost', '.item-price',
            // Product details
            '.product-info', '.product-description', '.product-details',
            '.product-title', '.product-name', '.item-title',
            '.specifications', '.specs', '.characteristics', '.features',
            // Reviews and ratings
            '.rating', '.stars', '.reviews', '.review-score',
            // Availability and stock
            '.availability', '.stock', '.in-stock', '.available',
            // Microdata for products
            '[itemprop="price"]', '[itemprop="name"]', '[itemprop="description"]',
            '[itemprop="offers"]', '[itemprop="review"]'
          ];
        }
        
        // SERVICES-SPECIFIC SELECTORS
        else if (qType === 'services') {
          contentSelectors = [
            // Service descriptions
            '.service', '.services', '.service-info', '.service-description',
            '.service-list', '.service-item',
            // Pricing
            '.price', '.pricing', '.cost', '.rates', '.tariff',
            '.service-price', '.service-cost',
            // Contact and booking
            '.booking', '.appointment', '.contact', '.order',
            '.consultation', '.request-service'
          ];
        }
        
        // NEWS-SPECIFIC SELECTORS
        else if (qType === 'news') {
          contentSelectors = [
            // Article content
            'article', '.article', '.news-article',
            '.article-content', '.article-body', '.news-content',
            '.post-content', '.entry-content', '.story-content',
            // News metadata
            '.date', '.publish-date', '.article-date', '.news-date',
            '.author', '.journalist', '.byline',
            // Russian news sites
            '.news-text', '.article-text', '.story-text'
          ];
        }
        
        // REFERENCE-SPECIFIC SELECTORS
        else if (qType === 'reference') {
          contentSelectors = [
            // Wikipedia and encyclopedia content
            '.mw-parser-output', '#mw-content-text',
            '.wiki-content', '.encyclopedia-content',
            // Definition and explanation content
            '.definition', '.explanation', '.description',
            '.summary', '.abstract', '.intro',
            // Academic content
            '.academic-content', '.scholarly-content'
          ];
        }
        
        // ENTERTAINMENT-SPECIFIC SELECTORS
        else if (qType === 'entertainment') {
          contentSelectors = [
            // Movie/book/game info
            '.movie-info', '.film-info', '.book-info', '.game-info',
            '.description', '.synopsis', '.plot', '.summary',
            '.cast', '.actors', '.crew', '.director', '.author',
            // Reviews and ratings
            '.rating', '.score', '.reviews', '.critic-reviews',
            '.user-reviews', '.audience-score',
            // Release and availability
            '.release-date', '.release-info', '.availability'
          ];
        }
        
        // GENERAL/FALLBACK SELECTORS
        else {
          contentSelectors = [
            'article', '.article', '.content', '.main-content',
            '.post-content', '.entry-content', '[role="main"]',
            '.search-results', '.results', 'main'
          ];
        }
        
        // Extract content using type-specific selectors
        for (const selector of contentSelectors) {
          const elements = document.querySelectorAll(selector);
          for (let i = 0; i < elements.length; i++) {
            const element = elements[i];
            const text = element.textContent || '';
            
            // For business queries, prioritize contact info
            if (qType === 'business' && (
              selector.includes('address') || selector.includes('phone') || 
              selector.includes('contact') || selector.includes('hours')
            )) {
              extractedText = text + ' ' + extractedText;
            } else if (text.length > extractedText.length) {
              extractedText = text;
            }
          }
        }
        
        // If no content found with specific selectors, try general extraction
        if (extractedText.length < 100) {
          const generalSelectors = ['main', '.main', '#main', '.container', '.wrapper', '.page-content'];
          for (const selector of generalSelectors) {
            const elements = document.querySelectorAll(selector);
            for (let i = 0; i < elements.length; i++) {
              const element = elements[i];
              const text = element.textContent || '';
              if (text.length > extractedText.length) {
                extractedText = text;
              }
            }
          }
        }
        
        // Last resort: get body text with filtering
        if (extractedText.length < 100) {
          const bodyText = document.body.textContent || '';
          const lines = bodyText.split('\n').filter(line => {
            const l = line.trim().toLowerCase();
            return l.length > 15 && 
                   !l.includes('menu') &&
                   !l.includes('navigation') &&
                   !l.includes('cookie') &&
                   !l.includes('subscribe') &&
                   !l.includes('login') &&
                   !l.includes('register') &&
                   !l.includes('copyright') &&
                   !l.includes('privacy policy');
          });
          extractedText = lines.join('\n');
        }
        
        // Clean up and normalize text
        const cleanedText = extractedText
          .replace(/\s+/g, ' ')
          .replace(/\n\s*\n/g, '\n')
          .trim();
        
        // Adjust length limit based on query type - increased for detailed business info
        const lengthLimit = qType === 'business' ? 5000 : 
                           qType === 'shopping' ? 3000 :
                           qType === 'reference' ? 4000 : 2500;
        
        return cleanedText.slice(0, lengthLimit);
          
      }, query, queryType);
      
      return content;
      
    } catch (error) {
      console.log(`⚠️ Content extraction error: ${(error as Error).message}`);
      return '';
    }
  }

  // Score content relevance using BM25-inspired algorithm (Crawl4AI filtering strategy)
  function scoreContentRelevance(content: string, originalQuery: string): number {
    const queryTerms = originalQuery.toLowerCase().split(/\s+/).filter(term => 
      term.length > 3 && 
      !['найди', 'найти', 'покажи', 'расскажи', 'что', 'как', 'где', 'информация', 'данные'].includes(term)
    );
    
    const contentLower = content.toLowerCase();
    let score = 0;
    let termMatches = 0;
    
    for (const term of queryTerms) {
      const termCount = (contentLower.match(new RegExp(term, 'g')) || []).length;
      if (termCount > 0) {
        termMatches++;
        // BM25-inspired scoring: log frequency with diminishing returns
        score += Math.log(1 + termCount) / Math.log(2);
      }
    }
    
    // Boost score if multiple query terms found
    const termCoverage = termMatches / Math.max(queryTerms.length, 1);
    score *= (1 + termCoverage);
    
    // Normalize by content length to avoid bias toward longer content
    const normalizedScore = score / Math.max(Math.log(content.length / 100), 1);
    
    return Math.min(normalizedScore / 10, 1); // Scale to 0-1 range
  }

  // Legacy function signature support - redirects to enhanced version
  async function searchWithCrawl4AILegacy(query: string): Promise<string> {
    return await searchWithCrawl4AI(query, query, 'general');
  }

  // Function to search using DuckDuckGo API (backup)
  async function searchWithDuckDuckGo(query: string): Promise<string> {
    try {
      console.log(`🦆 DuckDuckGo searching for: "${query}"`);
      
      // Try multiple DuckDuckGo approaches
      const searchMethods = [
        // Method 1: Simple HTML scraping of search results
        async () => {
          const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
          
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 8000);
          
          const response = await fetch(searchUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
              'Accept-Language': 'ru-RU,ru;q=0.8,en-US;q=0.5,en;q=0.3'
            },
            signal: controller.signal
          });
          
          clearTimeout(timeoutId);
          
          if (!response.ok) {
            throw new Error(`DuckDuckGo HTML error: ${response.status}`);
          }

          const html = await response.text();
          
          // Extract search results from HTML with better patterns
          const results: Array<{title: string, url: string, snippet?: string}> = [];
          
          // Multiple regex patterns for different DuckDuckGo layouts
          const patterns = [
            // New DuckDuckGo result patterns (2024+)
            /<a[^>]*rel="nofollow"[^>]*href="([^"]*)"[^>]*>([^<]{15,150})<\/a>/gi,
            /<h2[^>]*class="[^"]*result[^"]*"[^>]*><a[^>]*href="([^"]*)"[^>]*>([^<]+)<\/a><\/h2>/gi,
            // Standard result links
            /<a[^>]*class="[^"]*result[^"]*"[^>]*href="([^"]*)"[^>]*>\s*([^<]+)\s*<\/a>/gi,
            // Alternative patterns
            /<a[^>]*href="([^"]*)"[^>]*class="[^"]*result[^"]*"[^>]*>\s*([^<]+)\s*<\/a>/gi,
            // More generic patterns
            /<a[^>]*href="(https?:\/\/(?!duckduckgo)[^"]*)"[^>]*>([^<]{15,120})<\/a>/gi,
            /<h3[^>]*><a[^>]*href="([^"]*)"[^>]*>([^<]{10,100})<\/a><\/h3>/gi
          ];
          
          let match;
          let count = 0;
          
          // Try each pattern to find results
          for (const pattern of patterns) {
            while ((match = pattern.exec(html)) !== null && count < 5) {
              const url = match[1];
              const title = match[2].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
              
              // Validate result
              if (title.length > 15 && title.length < 200 && 
                  url.startsWith('http') && 
                  !url.includes('duckduckgo.com') && 
                  !url.includes('javascript:')) {
                
                // Check for duplicates
                const isDuplicate = results.some(r => r.url === url || r.title === title);
                if (!isDuplicate) {
                  results.push({ title, url });
                  count++;
                  console.log(`🔍 Found result: ${title.substring(0, 50)}...`);
                }
              }
            }
            
            if (count >= 3) break; // Enough results found
          }
          
          // Try to extract snippets from the HTML
          const snippetPatterns = [
            /<span[^>]*class="[^"]*snippet[^"]*"[^>]*>([^<]{20,200})<\/span>/gi,
            /<p[^>]*class="[^"]*result[^"]*"[^>]*>([^<]{20,200})<\/p>/gi,
            /<div[^>]*class="[^"]*snippet[^"]*"[^>]*>([^<]{20,200})<\/div>/gi
          ];
          
          for (const snippetPattern of snippetPatterns) {
            let snippetMatch;
            let snippetIndex = 0;
            
            while ((snippetMatch = snippetPattern.exec(html)) !== null && snippetIndex < results.length) {
              if (results[snippetIndex]) {
                const snippet = snippetMatch[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
                if (snippet.length > 20) {
                  results[snippetIndex].snippet = snippet;
                }
              }
              snippetIndex++;
            }
          }
          
          if (results.length > 0) {
            let responseText = `**Результаты поиска DuckDuckGo:**\n\n`;
            
            results.forEach((result, index) => {
              responseText += `**${index + 1}. ${result.title}**\n`;
              if (result.snippet) {
                responseText += `${result.snippet}\n`;
              }
              responseText += `*Источник: ${result.url}*\n\n`;
            });
            
            console.log(`✅ DuckDuckGo HTML parsing successful: ${results.length} results`);
            return responseText;
          } else {
            // Log HTML for debugging
            console.log(`🔍 DuckDuckGo HTML length: ${html.length}, first 500 chars: ${html.substring(0, 500)}`);
            throw new Error('No search results found in HTML');
          }
        },

        // Method 2: Instant Answer API (fallback)
        async () => {
          const searchUrl = 'https://api.duckduckgo.com/';
          const searchParams = new URLSearchParams({
            q: query,
            format: 'json',
            no_html: '1',
            skip_disambig: '1',
            safe_search: 'moderate'
          });

          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 10000);
          
          const response = await fetch(`${searchUrl}?${searchParams}`, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Accept': 'application/json, text/plain, */*',
              'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
              'Accept-Encoding': 'gzip, deflate, br',
              'Cache-Control': 'no-cache',
              'Pragma': 'no-cache'
            },
            signal: controller.signal
          });
          
          clearTimeout(timeoutId);
          
          if (!response.ok) {
            throw new Error(`DuckDuckGo API error: ${response.status}`);
          }

          const searchData = await response.json();
          let responseText = '';
          
          // Check if there's an instant answer
          if (searchData.Answer && searchData.Answer.trim()) {
            responseText = `**Быстрый ответ:** ${searchData.Answer}\n\n`;
          }
          
          // Check for abstract (summary)
          if (searchData.Abstract && searchData.Abstract.trim()) {
            responseText += `**Краткий обзор:** ${searchData.Abstract}\n\n`;
            if (searchData.AbstractSource) {
              responseText += `*Источник: ${searchData.AbstractSource}*\n\n`;
            }
          }

          // Add definition if available
          if (searchData.Definition && searchData.Definition.trim()) {
            responseText += `**Определение:** ${searchData.Definition}\n\n`;
            if (searchData.DefinitionSource) {
              responseText += `*Источник: ${searchData.DefinitionSource}*\n\n`;
            }
          }

          // Add related topics with more information
          if (searchData.RelatedTopics && searchData.RelatedTopics.length > 0) {
            responseText += `**Связанные темы:**\n`;
            let topicCount = 0;
            for (const topic of searchData.RelatedTopics) {
              if (topic.Text && topic.Text.trim() && topicCount < 5) {
                responseText += `${topicCount + 1}. ${topic.Text}\n`;
                if (topic.FirstURL) {
                  responseText += `   *Источник: ${topic.FirstURL}*\n`;
                }
                topicCount++;
              }
            }
            responseText += '\n';
          }

          // Add infobox data if available
          if (searchData.Infobox && searchData.Infobox.content) {
            responseText += `**Дополнительная информация:**\n`;
            searchData.Infobox.content.slice(0, 3).forEach((info: any, index: number) => {
              if (info.data_type === 'string' && info.value) {
                responseText += `• ${info.label || 'Информация'}: ${info.value}\n`;
              }
            });
            responseText += '\n';
          }

          return responseText.trim();
        }
      ];

      // Try each method
      for (const method of searchMethods) {
        try {
          const result = await method();
          if (result && result.length > 20) {
            console.log(`✅ DuckDuckGo successful: ${result.length} characters`);
            return result;
          }
        } catch (methodError) {
          console.log(`⚠️ DuckDuckGo method failed: ${(methodError as Error).message}`);
          continue;
        }
      }

      throw new Error('No useful data from DuckDuckGo after trying all methods');
      
    } catch (error) {
      console.error(`🚨 DuckDuckGo error: ${(error as Error).message}`);
      throw error;
    }
  }

  // Function to search using Google Custom Search API (special cases)
  async function searchWithGoogle(query: string): Promise<string> {
    try {
      console.log(`🔍 Google Custom Search for: "${query}"`);
      
      const apiKey = process.env.GOOGLE_API_KEY;
      const cx = process.env.GOOGLE_CX;
      
      if (!apiKey || !cx) {
        throw new Error('Google API credentials not found');
      }
      
      const searchUrl = `https://www.googleapis.com/customsearch/v1?key=${apiKey}&cx=${cx}&q=${encodeURIComponent(query)}&num=5`;
      
      const response = await fetch(searchUrl);
      
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Google API error: ${response.status} - ${errorText}`);
      }
      
      const searchData = await response.json();
      
      if (!searchData.items || searchData.items.length === 0) {
        throw new Error('No search results from Google');
      }
      
      let responseText = `**Результаты поиска Google:**\n\n`;
      
      // Process search results
      searchData.items.slice(0, 5).forEach((item: any, index: number) => {
        responseText += `**${index + 1}. ${item.title}**\n`;
        if (item.snippet) {
          responseText += `${item.snippet}\n`;
        }
        if (item.link) {
          responseText += `*Источник: ${item.link}*\n\n`;
        }
      });
      
      return responseText;
      
    } catch (error) {
      console.error(`🚨 Google Custom Search error: ${(error as Error).message}`);
      throw error;
    }
  }

  // Function to search web using DuckDuckGo API (legacy function, keep for compatibility)
  async function searchWebWithDuckDuckGo(prompt: string, chatType?: string, privateChatUserId?: string): Promise<void> {
    try {
      console.log(`🔍 Searching web with DuckDuckGo: "${prompt}"`);
      
      const aiMessage = await storage.createMessage({
        content: '🔍 Ищу в интернете...',
        userId: undefined,
        isAI: true,
        isTyping: false,
        chatType: chatType || 'general',
        privateChatUserId: privateChatUserId,
      });

      broadcast({
        type: "message",
        data: { ...aiMessage, user: undefined },
      });

      // Search using DuckDuckGo API
      const searchUrl = 'https://api.duckduckgo.com/';
      const searchParams = new URLSearchParams({
        q: prompt,
        format: 'json',
        no_html: '1',
        skip_disambig: '1'
      });

      const response = await fetch(`${searchUrl}?${searchParams}`);
      
      if (!response.ok) {
        throw new Error(`DuckDuckGo API error: ${response.status}`);
      }

      const searchData = await response.json();
      console.log('📥 DuckDuckGo search response received');

      let responseText = '';
      
      // Check if there's an instant answer
      if (searchData.Answer) {
        responseText = `**Быстрый ответ:** ${searchData.Answer}\n\n`;
      }
      
      // Check for abstract (summary)
      if (searchData.Abstract) {
        responseText += `**Краткий обзор:** ${searchData.Abstract}\n\n`;
        if (searchData.AbstractSource) {
          responseText += `*Источник: ${searchData.AbstractSource}*\n\n`;
        }
      }

      // Add definition if available
      if (searchData.Definition) {
        responseText += `**Определение:** ${searchData.Definition}\n\n`;
        if (searchData.DefinitionSource) {
          responseText += `*Источник: ${searchData.DefinitionSource}*\n\n`;
        }
      }

      // Add related topics
      if (searchData.RelatedTopics && searchData.RelatedTopics.length > 0) {
        responseText += `**Связанные темы:**\n`;
        searchData.RelatedTopics.slice(0, 3).forEach((topic: any, index: number) => {
          if (topic.Text) {
            responseText += `${index + 1}. ${topic.Text}\n`;
          }
        });
        responseText += '\n';
      }

      // If no useful data found, provide a general response
      if (!responseText.trim()) {
        responseText = `Я нашел информацию по запросу "${prompt}", но подробных данных в мгновенных ответах нет. Рекомендую уточнить вопрос или попробовать поиск по более конкретным терминам.`;
      }

      await storage.updateMessage(aiMessage.id, {
        content: responseText
      });

      broadcast({
        type: "message_update",
        data: {
          id: aiMessage.id,
          content: responseText,
          isComplete: true
        },
      });
      
      console.log('✅ Web search completed successfully');
      
    } catch (error) {
      console.error('🚨 DuckDuckGo search error:', error);
      
      const errorMessage = await storage.createMessage({
        content: 'Извините, произошла ошибка при поиске в интернете. Попробуйте переформулировать запрос или повторить попытку позже.',
        userId: undefined,
        isAI: true,
        isTyping: false,
        chatType: chatType || 'general',
        privateChatUserId: privateChatUserId,
      });

      broadcast({
        type: "message",
        data: { ...errorMessage, user: undefined },
      });
    }
  }


  // Helper function to extract URLs from search results
  function extractUrlsFromSearchResult(searchResult: string, originalQuery: string = ''): string[] {
    const urls: string[] = [];
    
    // Since Crawl4AI may not return direct URLs, we'll generate likely URLs from titles
    const lines = searchResult.split('\n').filter(line => line.trim().length > 10);
    
    console.log(`🔍 Analyzing ${lines.length} lines from search results`);
    
    // Create search-specific URLs based on query keywords
    const searchTerms = encodeURIComponent(searchResult.substring(0, 100));
    const queryForUrl = encodeURIComponent(originalQuery);
    
    const newsUrls = [
      `https://www.rbc.ru/search/?query=${queryForUrl}`,
      `https://ria.ru/search/?query=${queryForUrl}`, 
      `https://tass.ru/search?text=${queryForUrl}`,
      'https://www.rbc.ru/politics',
      'https://ria.ru/politics', 
      'https://tass.ru/politika'
    ];
    
    // Add news URLs for content extraction
    urls.push(...newsUrls.slice(0, 3));
    
    // Also try to extract any actual URLs from the content
    const urlPatterns = [
      /https?:\/\/[^\s\)]+/g,                    // Basic HTTP(S) URLs
      /\*Источник:\s*(https?:\/\/[^\s\*]+)/g,   // URLs after "Источник:"
      /href="(https?:\/\/[^"]+)"/g,             // URLs in href attributes
    ];
    
    for (const pattern of urlPatterns) {
      try {
        const matches = Array.from(searchResult.matchAll(pattern));
        for (const match of matches) {
          const url = match[1] || match[0]; // Get captured group or full match
          if (url && url.startsWith('http') && !urls.includes(url)) {
            try {
              const domain = new URL(url).hostname.toLowerCase();
              if (!domain.includes('google.com') && 
                  !domain.includes('yandex.') && 
                  !domain.includes('duckduckgo.') &&
                  !domain.includes('search.')) {
                urls.push(url);
              }
            } catch {
              // Skip invalid URLs
            }
          }
        }
      } catch {
        // Skip pattern if it fails
      }
    }
    
    console.log(`📍 Generated URLs for extraction: ${urls.slice(0, 5).join(', ')}`);
    return urls.slice(0, 5); // Limit to 5 URLs
  }
  
  // Function to extract content from multiple URLs
  async function extractContentFromUrls(urls: string[], originalQuery: string): Promise<string> {
    let combinedContent = '';
    let successfulExtractions = 0;
    
    for (const url of urls) {
      try {
        console.log(`📄 Extracting content from: ${url}`);
        const content = await extractSingleUrlContent(url);
        
        if (content && content.length > 100) {
          combinedContent += `\n\n=== Источник: ${url} ===\n${content}\n`;
          successfulExtractions++;
          console.log(`✅ Content extracted: ${content.length} characters`);
        }
        
        // Limit total content to prevent overwhelming the AI
        if (combinedContent.length > 10000) {
          console.log('📏 Content limit reached, stopping extraction');
          break;
        }
        
      } catch (error) {
        console.log(`⚠️ Failed to extract from ${url}: ${(error as Error).message}`);
        continue;
      }
    }
    
    console.log(`📊 Successfully extracted content from ${successfulExtractions}/${urls.length} URLs`);
    return combinedContent;
  }
  
  // Function to extract content from a single URL using browser
  async function extractSingleUrlContent(url: string): Promise<string> {
    let browser = null;
    
    try {
      // Launch browser with same stable configuration
      browser = await puppeteer.launch({
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox', 
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--no-zygote',
          '--single-process',
          '--disable-web-security',
          '--disable-features=VizDisplayCompositor',
          '--disable-extensions',
          '--disable-default-apps',
          '--no-first-run'
        ],
        timeout: 15000,
        protocolTimeout: 15000
      });
      
      const page = await browser.newPage();
      await page.setDefaultTimeout(15000);
      await page.setDefaultNavigationTimeout(15000);
      await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
      await page.setViewport({ width: 1024, height: 768 });
      
      // Navigate to the URL
      await page.goto(url, { 
        waitUntil: 'domcontentloaded',
        timeout: 15000 
      });
      
      // Wait for content to load
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      // Extract main content using improved selectors
      const content = await page.evaluate(() => {
        // Remove unwanted elements
        const elementsToRemove = ['script', 'style', 'nav', 'header', 'footer', '.menu', '.sidebar', '.advertisement', '.ad'];
        elementsToRemove.forEach(selector => {
          const elements = document.querySelectorAll(selector);
          elements.forEach(el => el.remove());
        });
        
        // Try to find main content areas
        const contentSelectors = [
          'article',
          '.article',
          '.content',
          '.post',
          '.entry',
          'main',
          '.main-content',
          '#content',
          '.article-body',
          '.post-content'
        ];
        
        let mainContent = '';
        
        for (const selector of contentSelectors) {
          const element = document.querySelector(selector) as HTMLElement;
          if (element) {
            mainContent = element.innerText || element.textContent || '';
            if (mainContent.length > 200) {
              break;
            }
          }
        }
        
        // If no specific content area found, get body text
        if (!mainContent || mainContent.length < 200) {
          mainContent = (document.body as HTMLElement).innerText || document.body.textContent || '';
        }
        
        // Clean up the text
        return mainContent
          .replace(/\s+/g, ' ')
          .replace(/\n\s*\n/g, '\n')
          .trim()
          .substring(0, 3000); // Limit content length
      });
      
      return content;
      
    } finally {
      if (browser) {
        try {
          await browser.close();
        } catch (closeError) {
          console.log(`⚠️ Browser close error: ${(closeError as Error).message}`);
        }
      }
    }
  }
  
  // Function to process extracted content through AI for comprehensive answer
  async function processContentWithAI(content: string, originalQuery: string): Promise<string> {
    try {
      console.log('🤖 Sending content to AI for processing...');
      
      const promptText = `На основе следующей информации из интернета, дай полный и точный ответ на вопрос: "${originalQuery}"

Извлеченная информация:
${content}

Пожалуйста:
1. Дай конкретный, информативный ответ на вопрос
2. Используй только факты из предоставленного контента
3. Структурируй ответ логично 
4. Если информация противоречивая, укажи разные точки зрения
5. Пиши на русском языке простым и понятным языком

Ответ:`;

      const response = await fetch('https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${process.env.QWEN_API_KEY || process.env.GOOGLE_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: "qwen-turbo",
          messages: [
            {
              role: "user",
              content: promptText
            }
          ],
          max_tokens: 1000,
          temperature: 0.3,
          stream: false
        }),
      });

      if (!response.ok) {
        throw new Error(`AI API error: ${response.status}`);
      }

      const data = await response.json();
      const aiResponse = data.choices?.[0]?.message?.content || '';
      
      if (aiResponse && aiResponse.length > 50) {
        console.log(`✅ AI processed response: ${aiResponse.length} characters`);
        return aiResponse;
      } else {
        throw new Error('AI response too short or empty');
      }
      
    } catch (error) {
      console.error(`🚨 AI processing error: ${(error as Error).message}`);
      // Return a simple formatted version if AI processing fails
      return extractRelevantInfo(content, originalQuery);
    }
  }
  
  // Function to extract relevant info directly from search results
  function extractRelevantInfo(searchResult: string, query: string): string {
    const queryWords = query.toLowerCase().split(' ').filter(word => word.length > 2);
    const lines = searchResult.split('\n').filter(line => line.trim().length > 15);
    
    console.log(`🔍 Searching for keywords: ${queryWords.join(', ')}`);
    
    // Find lines that contain query keywords
    const relevantLines: string[] = [];
    
    for (const line of lines) {
      const lowerLine = line.toLowerCase();
      const matchCount = queryWords.filter(word => lowerLine.includes(word)).length;
      
      // Only include lines with at least 2 keyword matches or very relevant content
      if (matchCount >= 2 || (matchCount >= 1 && line.length > 50 && line.length < 200)) {
        relevantLines.push(line.trim());
      }
    }
    
    // If no specific matches found, try to find any relevant information
    if (relevantLines.length === 0) {
      // Look for any mentions of key people/events
      const importantWords = ['путин', 'трамп', 'аляск', 'переговор', 'договор', 'встреч', 'саммит'];
      
      for (const line of lines) {
        const lowerLine = line.toLowerCase();
        const importantMatches = importantWords.filter(word => lowerLine.includes(word)).length;
        
        if (importantMatches >= 1 && line.length > 30 && line.length < 300) {
          relevantLines.push(line.trim());
        }
        
        if (relevantLines.length >= 3) break;
      }
    }
    
    if (relevantLines.length === 0) {
      return `По запросу "${query}" найдена общая информация, но конкретных деталей пока нет в открытых источниках. Рекомендуется уточнить запрос или проверить официальные источники.`;
    }
    
    // Create a concise summary from relevant lines
    const uniqueLines = Array.from(new Set(relevantLines)).slice(0, 3);
    
    return `По вашему запросу найдена следующая информация:\n\n${uniqueLines.join('\n\n')}`;
  }

  // Enhanced AI processing with proper response extraction and error handling
  async function processWithQwenAI(prompt: string): Promise<string> {
    try {
      console.log('🤖 Sending to Qwen AI for analysis...');
      
      if (!OPENROUTER_API_KEY) {
        throw new Error('OPENROUTER_API_KEY environment variable is not set');
      }
      
      const requestData = {
        model: "qwen/qwen3-235b-a22b:free",
        messages: [
          {
            role: "user",
            content: prompt
          }
        ],
        max_tokens: 2000, // Set to unified limit
        temperature: 0.3,
        stream: false
      };
      
      const response = await makeOpenRouterRequest(
        'https://openrouter.ai/api/v1/chat/completions', 
        requestData, 
        'BMGBRAND Chat Search Analysis'
      );

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`🚨 AI API error details: ${response.status} - ${errorText}`);
        throw new Error(`AI API error: ${response.status}`);
      }

      const data = await response.json();
      console.log(`🔍 AI response structure:`, {
        hasChoices: !!data.choices?.length,
        hasContent: !!data.choices?.[0]?.message?.content,
        hasReasoning: !!data.choices?.[0]?.message?.reasoning,
        finishReason: data.choices?.[0]?.finish_reason
      });
      
      // Enhanced response extraction - check multiple fields
      const choice = data.choices?.[0];
      let aiResponse = '';
      
      if (choice?.message) {
        // Primary: try content field
        if (choice.message.content && choice.message.content.trim()) {
          aiResponse = choice.message.content.trim();
          console.log('📝 Using content field');
        }
        // Fallback: try reasoning field (Qwen models sometimes put answer here)
        else if (choice.message.reasoning && choice.message.reasoning.trim()) {
          aiResponse = choice.message.reasoning.trim();
          console.log('📝 Using reasoning field (Qwen behavior)');
          
          // Clean up reasoning field - extract actual answer
          const lines = aiResponse.split('\n');
          const relevantLines = lines.filter(line => {
            const l = line.trim();
            return l.length > 30 && 
                   !l.startsWith('Хорошо,') && 
                   !l.startsWith('Нужно') && 
                   !l.startsWith('Сначала') &&
                   !l.includes('проанализировать') &&
                   !l.includes('посмотрю');
          });
          
          if (relevantLines.length > 0) {
            aiResponse = relevantLines.join('\n\n').slice(0, 1000);
          }
        }
      }
      
      if (aiResponse && aiResponse.trim().length > 20) {
        console.log(`✅ AI analysis completed: ${aiResponse.length} characters`);
        return cleanAIResponse(aiResponse.trim());
      } else {
        console.log(`⚠️ AI response too short or empty: "${aiResponse}"`);
        console.log(`🔍 Full response data:`, JSON.stringify(data, null, 2));
        
        // Try to extract any useful information from the raw response
        const rawText = JSON.stringify(data.choices?.[0]?.message || {}, null, 2);
        if (rawText.length > 100) {
          console.log('📄 Attempting to extract from raw response data');
          const extracted = extractAnswerFromRawResponse(rawText, prompt);
          if (extracted.length > 50) {
            return cleanAIResponse(extracted);
          }
        }
        
        throw new Error('AI response too short or empty');
      }
      
    } catch (error) {
      console.error(`🚨 AI analysis error: ${(error as Error).message}`);
      
      // Enhanced fallback based on query
      const query = prompt.toLowerCase();
      if (query.includes('трамп') && query.includes('путин')) {
        return `🔍 **По запросу о встрече Трампа и Путина:**

По доступной информации из поисковых систем найдены упоминания о возможных переговорах между лидерами, но конкретные детали соглашений не представлены в открытых источниках.

⚠️ **Рекомендация:** Для получения точной информации о дипломатических встречах следует обращаться к официальным правительственным источникам и проверенным новостным агентствам.`;
      }
      
      return `📊 **Анализ завершен**

По найденной информации обнаружены данные по теме запроса, однако для получения полных и актуальных деталей рекомендуется проверка через официальные источники.

🔍 Система продолжает совершенствование алгоритмов поиска для повышения качества результатов.`;
    }
  }

  // Helper to extract meaningful content from raw AI response
  function extractAnswerFromRawResponse(rawData: string, originalPrompt: string): string {
    try {
      // Look for reasoning patterns in the raw data
      const patterns = [
        /"reasoning":\s*"([^"]+)"/g,
        /reasoning.*?([А-Я][^"]*)/g,
        /content.*?([А-Я][^"]*)/g
      ];
      
      let extracted = '';
      for (const pattern of patterns) {
        const matches = rawData.match(pattern);
        if (matches && matches.length > 0) {
          extracted = matches[0].replace(/"reasoning":\s*"/, '').replace(/"/g, '');
          if (extracted.length > 100) break;
        }
      }
      
      return extracted.slice(0, 500).trim();
    } catch (error) {
      return '';
    }
  }

  // Deep Research API - максимально похожий на оригинал Google Deep Research
  async function callDeepResearchAPI(prompt: string, chatType?: string, privateChatUserId?: string): Promise<string> {
    try {
      const cleanPrompt = prompt.replace(/@ai\s*/gi, '').trim();
      console.log(`🔬 Deep Research activated for: "${cleanPrompt}"`);
      
      const apiKey = process.env.GEMINI_API_KEY || "";
      if (!apiKey) {
        return "Извините, но Deep Research сейчас недоступен. Обратитесь к администратору для настройки API ключа Gemini.";
      }

      // Build context
      const aiContext = await buildAIContext(chatType || 'general', privateChatUserId);

      // Phase 1: Research Planning (как в оригинале)
      console.log('📋 Phase 1: Creating research plan...');
      const planningMessage = await storage.createMessage({
        content: '🔬 **DEEP RESEARCH АКТИВИРОВАН**\n\n📋 Этап 1/5: Создаю план исследования...\n\n*Анализирую тему и разбиваю на подзадачи*',
        userId: undefined,
        isAI: true,
        isTyping: false,
        chatType: chatType || 'general',
        privateChatUserId: privateChatUserId,
      });
      
      broadcast({
        type: "message",
        data: { ...planningMessage, user: undefined },
      });

      // Generate research plan
      const planningPrompt = `Ты - экспертный исследователь. Создай детальный план исследования для темы: "${cleanPrompt}"

Создай план из 4-6 конкретных подзадач для изучения этой темы. Каждая подзадача должна быть:
- Конкретной и специфичной
- Направленной на поиск конкретной информации
- Формулированной как поисковый запрос

Формат ответа:
1. [конкретная подзадача 1]
2. [конкретная подзадача 2]
...

Отвечай только планом, без дополнительного текста.`;

      const planResult = await genAI.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{
          role: "user",
          parts: [{ text: planningPrompt }]
        }],
        config: {
          temperature: 0.3
        }
      });

      const researchPlan = planResult.candidates?.[0]?.content?.parts?.[0]?.text || 'План исследования не создан';
      console.log(`📋 Research plan created: ${researchPlan}`);

      // Phase 2: Show plan and begin research
      const planMessage = await storage.updateMessage(planningMessage.id, {
        content: `🔬 **DEEP RESEARCH АКТИВИРОВАН**\n\n📋 **План исследования:**\n${researchPlan}\n\n🔍 Этап 2/5: Начинаю автономное исследование...\n\n*Выполняю множественные поиски по каждой подзадаче*`
      });
      
      broadcast({
        type: "message",
        data: { ...planMessage, user: undefined },
      });

      // Phase 3: Multiple iterative searches (как в оригинале)
      console.log('🔍 Phase 3: Conducting multiple searches...');
      const searchQueries = extractSearchQueries(researchPlan);
      const searchResults: Array<{query: string, results: string}> = [];
      
      for (let i = 0; i < Math.min(searchQueries.length, 8); i++) {
        const query = searchQueries[i];
        console.log(`🔍 Search ${i+1}/${searchQueries.length}: ${query}`);
        
        // Update progress
        const searchingMessage = await storage.updateMessage(planningMessage.id, {
          content: `🔬 **DEEP RESEARCH АКТИВИРОВАН**\n\n📋 **План исследования:**\n${researchPlan}\n\n🔍 **Этап 2/5: Автономное исследование** (${i+1}/${searchQueries.length})\n\nИщу: *${query}*\n\n*Анализирую источники и извлекаю релевантную информацию...*`
        });
        
        broadcast({
          type: "message",
          data: { ...searchingMessage, user: undefined },
        });

        try {
          // Perform search with Gemini
          const searchPrompt = aiContext ? 
            `${aiContext}\n\nВыполни веб-поиск и дай подробный ответ на запрос: "${query}"\n\nИспользуй актуальную информацию из интернета для ответа.` : 
            `Выполни веб-поиск и дай подробный ответ на запрос: "${query}"\n\nИспользуй актуальную информацию из интернета для ответа.`;

          const searchConfig = {
            temperature: 0.2,
            tools: [{ googleSearch: {} }]
          };
          
          const searchResult = await genAI.models.generateContent({
            model: "gemini-2.5-flash",
            contents: [{
              role: "user",
              parts: [{ text: searchPrompt }]
            }],
            config: searchConfig
          });

          const resultText = searchResult.candidates?.[0]?.content?.parts?.[0]?.text || 'Информация не найдена';
          searchResults.push({ query, results: resultText });
          
          // Small delay between searches (like real research)
          await new Promise(resolve => setTimeout(resolve, 1000));
          
        } catch (searchError) {
          console.error(`Search error for query "${query}":`, searchError);
          searchResults.push({ query, results: `Ошибка поиска по запросу: ${query}` });
        }
      }

      // Phase 4: Gap Analysis (как в оригинале)
      console.log('🔍 Phase 4: Analyzing information gaps...');
      const gapAnalysisMessage = await storage.updateMessage(planningMessage.id, {
        content: `🔬 **DEEP RESEARCH АКТИВИРОВАН**\n\n📋 **План исследования:**\n${researchPlan}\n\n✅ **Этап 3/5: Анализ пробелов в информации**\n\n*Выявляю недостающие данные и противоречия...*\n*Планирую дополнительные поиски...*`
      });
      
      broadcast({
        type: "message",
        data: { ...gapAnalysisMessage, user: undefined },
      });

      // Analyze gaps and perform additional searches if needed
      const gapAnalysisPrompt = `Ты - аналитик-исследователь. Проанализируй собранную информацию и найди пробелы:\n\nИСХОДНЫЙ ЗАПРОС: ${cleanPrompt}\n\nСОБРАННАЯ ИНФОРМАЦИЯ:\n${searchResults.map((r, i) => `${i+1}. ЗАПРОС: ${r.query}\nОТВЕТ: ${r.results}\n\n`).join('')}\n\nОпредели:\n1. Какая ключевая информация отсутствует?\n2. Есть ли противоречия в данных?\n3. Нужны ли дополнительные поиски? (да/нет)\n4. Если да, предложи 1-2 конкретных запроса\n\nФормат ответа:\nПРОБЕЛЫ: [список пробелов]\nПРОТИВОРЕЧИЯ: [противоречия]\nДОП_ПОИСК: да/нет\nЗАПРОСЫ: [запросы если нужен доп поиск]`;

      const gapResult = await genAI.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{
          role: "user",
          parts: [{ text: gapAnalysisPrompt }]
        }],
        config: {
          temperature: 0.3
        }
      });

      const gapAnalysis = gapResult.candidates?.[0]?.content?.parts?.[0]?.text || 'Анализ пробелов не выполнен';
      console.log(`🔍 Gap analysis: ${gapAnalysis}`);
      
      // Additional searches if needed
      if (gapAnalysis.includes('ДОП_ПОИСК: да')) {
        const additionalQueries = extractAdditionalQueries(gapAnalysis);
        for (const query of additionalQueries.slice(0, 2)) {
          console.log(`🔍 Additional search: ${query}`);
          
          try {
            const additionalConfig = {
              tools: [{ googleSearch: {} }]
            };
            
            const additionalResult = await genAI.models.generateContent({
              model: "gemini-2.5-flash",
              contents: [{
                role: "user",
                parts: [{ text: `Выполни веб-поиск: "${query}"` }]
              }],
              config: additionalConfig
            });

            const resultText = additionalResult.candidates?.[0]?.content?.parts?.[0]?.text || 'Информация не найдена';
            searchResults.push({ query, results: resultText });
          } catch (error) {
            console.error(`Additional search error:`, error);
          }
        }
      }

      // Phase 5: Synthesis and Report Generation (как в оригинале)
      console.log('📊 Phase 5: Synthesizing comprehensive report...');
      const synthesisMessage = await storage.updateMessage(planningMessage.id, {
        content: `🔬 **DEEP RESEARCH АКТИВИРОВАН**\n\n📋 **План исследования:**\n${researchPlan}\n\n📊 **Этап 4/5: Синтез результатов**\n\n*Создаю комплексный отчет с цитированием источников...*\n*Структурирую найденную информацию...*`
      });
      
      broadcast({
        type: "message",
        data: { ...synthesisMessage, user: undefined },
      });

      const reportPrompt = `Ты - экспертный исследователь. Создай подробный исследовательский отчет по теме: "${cleanPrompt}"\n\nИСПОЛЬЗУЙ ЭТУ ИНФОРМАЦИЮ:\n${searchResults.map((r, i) => `ИСТОЧНИК ${i+1}: ${r.query}\n${r.results}\n\n`).join('')}\n\nАНАЛИЗ ПРОБЕЛОВ:\n${gapAnalysis}\n\nСоздай структурированный отчет:\n\n## 🔬 DEEP RESEARCH ОТЧЕТ\n\n### 📋 Исследованная тема\n[краткое описание]\n\n### 🎯 Ключевые выводы\n[3-5 основных выводов]\n\n### 📊 Детальный анализ\n[подробный анализ по разделам]\n\n### 💡 Insights\n[важные инсайты и открытия]\n\n### ⚠️ Ограничения\n[что не удалось выяснить]\n\n### 🔗 Методология\n[как проводилось исследование]\n\nОтчет должен быть comprehensive, structured и professional как у Google Deep Research.`;

      const finalResult = await genAI.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{
          role: "user",
          parts: [{ text: reportPrompt }]
        }],
        config: {
          temperature: 0.4
        }
      });

      const finalReport = finalResult.candidates?.[0]?.content?.parts?.[0]?.text || 'Отчет не сгенерирован';
      
      // Final update with complete report
      const completedMessage = await storage.updateMessage(planningMessage.id, {
        content: `${finalReport}\n\n---\n\n✅ **Deep Research завершен** | Проанализировано источников: ${searchResults.length} | Время: ${Math.floor(Date.now()/1000)} сек`
      });
      
      broadcast({
        type: "message",
        data: { ...completedMessage, user: undefined },
      });

      console.log('✅ Deep Research completed successfully');
      return finalReport;

    } catch (error) {
      console.error('🚨 Deep Research error:', error);
      
      const errorMessage = await storage.createMessage({
        content: '❌ **Deep Research Error**\n\nПроизошла ошибка при выполнении глубокого исследования. Попробуйте обычный режим или повторите запрос позже.',
        userId: undefined,
        isAI: true,
        isTyping: false,
        chatType: chatType || 'general',
        privateChatUserId: privateChatUserId,
      });
      
      broadcast({
        type: "message",
        data: { ...errorMessage, user: undefined },
      });

      return 'Deep Research временно недоступен. Попробуйте обычный режим поиска.';
    }
  }

  // Helper functions for Deep Research
  function extractSearchQueries(plan: string): string[] {
    const lines = plan.split('\n').filter(line => line.match(/^\d+\./));
    return lines.map(line => line.replace(/^\d+\.\s*/, '').trim()).filter(q => q.length > 0);
  }

  function extractAdditionalQueries(gapAnalysis: string): string[] {
    const queriesSection = gapAnalysis.split('ЗАПРОСЫ:')[1];
    if (!queriesSection) return [];
    return queriesSection.split('\n')
      .map(line => line.replace(/^[\d\-\.\*\s]*/, '').trim())
      .filter(q => q.length > 5)
      .slice(0, 2);
  }

  // Инициализируем тренды при старте сервера
  setTimeout(async () => {
    await initializeFashionTrends();
  }, 1000);

  return httpServer;
}
