import { type User, type InsertUser, type Message, type InsertMessage, type MessageWithUser, type ConversationSummary, type InsertSummary, type Task, type InsertTask, type TaskWithUsers, type FashionTrend, type InsertFashionTrend, type DesignRecommendation, type InsertDesignRecommendation, type DesignVariation, type InsertDesignVariation, users, messages, conversationSummaries, tasks, fashionTrends, designRecommendations, designVariations } from "@shared/schema";
import { randomUUID } from "crypto";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { eq, desc, and, sql } from "drizzle-orm";

export interface IStorage {
  // User operations
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUserOnlineStatus(id: string, isOnline: boolean): Promise<void>;
  updateUserInteractions(id: string): Promise<void>;
  getAllUsers(): Promise<User[]>;
  
  // Message operations
  createMessage(message: InsertMessage): Promise<Message>;
  getMessages(limit?: number, chatType?: string, userId?: string): Promise<MessageWithUser[]>;
  updateMessage(id: string, updates: Partial<InsertMessage>): Promise<void>;
  updateMessageTyping(userId: string, isTyping: boolean): Promise<void>;
  deleteTypingMessages(): Promise<void>;
  clearAll(): Promise<void>;
  clearMessagesByChatType(chatType: string, userId?: string): Promise<void>;
  
  // AI Memory operations
  getMessageCount(chatType: string, userId?: string): Promise<number>;
  createSummary(summary: InsertSummary): Promise<ConversationSummary>;
  getSummaries(chatType: string, userId?: string, limit?: number): Promise<ConversationSummary[]>;
  getMessagesForSummary(chatType: string, startIndex: number, endIndex: number, userId?: string): Promise<MessageWithUser[]>;
  getLastSummaryIndex(chatType: string, userId?: string): Promise<number>;
  
  // Task operations
  createTask(task: InsertTask): Promise<Task>;
  getTasks(chatType?: string, userId?: string): Promise<TaskWithUsers[]>;
  getTask(id: string): Promise<TaskWithUsers | undefined>;
  updateTask(id: string, updates: Partial<InsertTask>): Promise<Task>;
  deleteTask(id: string): Promise<void>;
  getTasksByStatus(status: string, chatType?: string): Promise<TaskWithUsers[]>;
  getTasksByAssignee(assigneeId: string, chatType?: string): Promise<TaskWithUsers[]>;
  
  // Fashion Trends operations
  createFashionTrend(trend: InsertFashionTrend): Promise<FashionTrend>;
  getFashionTrends(category?: string, limit?: number): Promise<FashionTrend[]>;
  updateFashionTrend(id: string, updates: Partial<InsertFashionTrend>): Promise<FashionTrend>;
  getTrendingItems(limit?: number): Promise<FashionTrend[]>;
  
  // Design Recommendations operations
  createDesignRecommendation(recommendation: InsertDesignRecommendation): Promise<DesignRecommendation>;
  getDesignRecommendations(designType?: string, limit?: number): Promise<DesignRecommendation[]>;
  getRecommendationsByType(recommendationType: string, limit?: number): Promise<DesignRecommendation[]>;
  
  // Design Variations operations
  createDesignVariation(variation: InsertDesignVariation): Promise<DesignVariation>;
  getDesignVariations(originalImageUrl?: string, limit?: number): Promise<DesignVariation[]>;
  getVariationsByType(variationType: string, limit?: number): Promise<DesignVariation[]>;
  updateVariationPopularity(id: string, popularity: number): Promise<DesignVariation>;
}

export class MemStorage implements IStorage {
  private users: Map<string, User>;
  private messages: Map<string, Message>;
  private summaries: Map<string, ConversationSummary>;
  private tasks: Map<string, Task>;
  private fashionTrends: Map<string, FashionTrend>;
  private designRecommendations: Map<string, DesignRecommendation>;
  private designVariations: Map<string, DesignVariation>;

  constructor() {
    this.users = new Map();
    this.messages = new Map();
    this.summaries = new Map();
    this.tasks = new Map();
    this.fashionTrends = new Map();
    this.designRecommendations = new Map();
    this.designVariations = new Map();
  }

  async getUser(id: string): Promise<User | undefined> {
    return this.users.get(id);
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (user) => user.username === username,
    );
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const id = randomUUID();
    const user: User = { 
      ...insertUser, 
      id,
      lastSeen: new Date(),
      avatar: insertUser.avatar || null,
      isOnline: insertUser.isOnline || false,
      favoriteStyles: insertUser.favoriteStyles || null,
      communicationStyle: insertUser.communicationStyle || "standard",
      totalInteractions: 0,
    };
    this.users.set(id, user);
    return user;
  }

  async updateUserOnlineStatus(id: string, isOnline: boolean): Promise<void> {
    const user = this.users.get(id);
    if (user) {
      user.isOnline = isOnline;
      user.lastSeen = new Date();
      this.users.set(id, user);
    }
  }

  async updateUserInteractions(id: string): Promise<void> {
    const user = this.users.get(id);
    if (user) {
      user.totalInteractions = (user.totalInteractions || 0) + 1;
      this.users.set(id, user);
    }
  }

  async getAllUsers(): Promise<User[]> {
    return Array.from(this.users.values());
  }

  async createMessage(insertMessage: InsertMessage): Promise<Message> {
    const id = randomUUID();
    const message: Message = {
      ...insertMessage,
      id,
      timestamp: new Date(),
      userId: insertMessage.userId || null,
      isAI: insertMessage.isAI || false,
      isTyping: insertMessage.isTyping || false,
      chatType: insertMessage.chatType || "general",
      privateChatUserId: insertMessage.privateChatUserId || null,
      attachments: insertMessage.attachments || null,
      attachmentTypes: insertMessage.attachmentTypes || null,
      attachmentNames: insertMessage.attachmentNames || null,
      originalImageUrl: insertMessage.originalImageUrl || null,
      editPrompt: insertMessage.editPrompt || null,
    };
    this.messages.set(id, message);
    return message;
  }

  async getMessages(limit: number = 50, chatType: string = "general", userId?: string): Promise<MessageWithUser[]> {
    let messages = Array.from(this.messages.values())
      .filter(msg => !msg.isTyping)
      .filter(msg => {
        if (chatType === "private") {
          return msg.chatType === "private" && msg.privateChatUserId === userId;
        } else if (chatType === "design") {
          return msg.chatType === "design";
        }
        return msg.chatType === "general" || msg.chatType === null;
      })
      .sort((a, b) => (a.timestamp?.getTime() || 0) - (b.timestamp?.getTime() || 0))
      .slice(-limit);

    return messages.map(message => ({
      ...message,
      user: message.userId ? this.users.get(message.userId) : undefined,
    }));
  }

  async updateMessage(id: string, updates: Partial<InsertMessage>): Promise<void> {
    const message = this.messages.get(id);
    if (message) {
      const updatedMessage = { ...message, ...updates };
      this.messages.set(id, updatedMessage);
    }
  }

  async updateMessageTyping(userId: string, isTyping: boolean): Promise<void> {
    // Remove existing typing messages for this user
    const messagesToDelete: string[] = [];
    this.messages.forEach((message, id) => {
      if (message.userId === userId && message.isTyping) {
        messagesToDelete.push(id);
      }
    });
    messagesToDelete.forEach(id => this.messages.delete(id));

    // Add new typing message if typing
    if (isTyping) {
      const id = randomUUID();
      const message: Message = {
        id,
        content: "",
        userId,
        isAI: false,
        timestamp: new Date(),
        isTyping: true,
        chatType: "general",
        privateChatUserId: null,
        attachments: null,
        attachmentTypes: null,
        attachmentNames: null,
        originalImageUrl: null,
        editPrompt: null,
      };
      this.messages.set(id, message);
    }
  }

  async deleteTypingMessages(): Promise<void> {
    const messagesToDelete: string[] = [];
    this.messages.forEach((message, id) => {
      if (message.isTyping) {
        messagesToDelete.push(id);
      }
    });
    messagesToDelete.forEach(id => this.messages.delete(id));
  }

  // Helper method to clear all data
  async clearAll(): Promise<void> {
    this.users.clear();
    this.messages.clear();
  }

  // Clear messages by chat type
  async clearMessagesByChatType(chatType: string, userId?: string): Promise<void> {
    const messagesToDelete: string[] = [];
    this.messages.forEach((message, id) => {
      if (chatType === "private") {
        if (message.chatType === "private" && message.privateChatUserId === userId) {
          messagesToDelete.push(id);
        }
      } else if (chatType === "design") {
        if (message.chatType === "design") {
          messagesToDelete.push(id);
        }
      } else if (chatType === "general") {
        if (message.chatType === "general" || message.chatType === null) {
          messagesToDelete.push(id);
        }
      }
    });
    messagesToDelete.forEach(id => this.messages.delete(id));
  }

  // AI Memory operations (simple in-memory implementation)
  async getMessageCount(chatType: string, userId?: string): Promise<number> {
    let count = 0;
    this.messages.forEach(message => {
      if (chatType === "private" && userId) {
        if (message.chatType === "private" && message.privateChatUserId === userId && !message.isTyping) {
          count++;
        }
      } else if (chatType === "general") {
        if ((message.chatType === "general" || message.chatType === null) && !message.isTyping) {
          count++;
        }
      }
    });
    return count;
  }

  async createSummary(insertSummary: InsertSummary): Promise<ConversationSummary> {
    const id = randomUUID();
    const summary: ConversationSummary = {
      ...insertSummary,
      id,
      userId: insertSummary.userId || null,
      createdAt: new Date(),
    };
    this.summaries.set(id, summary);
    return summary;
  }

  async getSummaries(chatType: string, userId?: string, limit: number = 10): Promise<ConversationSummary[]> {
    const filtered: ConversationSummary[] = [];
    this.summaries.forEach(summary => {
      if (chatType === "private" && userId) {
        if (summary.chatType === "private" && summary.userId === userId) {
          filtered.push(summary);
        }
      } else if (chatType === "general") {
        if (summary.chatType === "general") {
          filtered.push(summary);
        }
      }
    });
    return filtered.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0)).slice(0, limit);
  }

  async getMessagesForSummary(chatType: string, startIndex: number, endIndex: number, userId?: string): Promise<MessageWithUser[]> {
    // Simple implementation - return all messages in range 
    const allMessages = Array.from(this.messages.values())
      .filter(message => {
        if (chatType === "private" && userId) {
          return message.chatType === "private" && message.privateChatUserId === userId && !message.isTyping;
        } else {
          return (message.chatType === "general" || message.chatType === null) && !message.isTyping;
        }
      })
      .sort((a, b) => a.timestamp!.getTime() - b.timestamp!.getTime())
      .slice(startIndex, endIndex + 1);

    return allMessages.map(message => ({ ...message, user: undefined }));
  }

  async getLastSummaryIndex(chatType: string, userId?: string): Promise<number> {
    const summaries = await this.getSummaries(chatType, userId, 1);
    return summaries.length > 0 ? summaries[0].endMessageIndex : 0;
  }

  // Task operations
  async createTask(insertTask: InsertTask): Promise<Task> {
    const id = randomUUID();
    const task: Task = {
      ...insertTask,
      id,
      title: insertTask.title,
      description: insertTask.description || null,
      status: insertTask.status || "pending",
      priority: insertTask.priority || "medium",
      assignedTo: insertTask.assignedTo || null,
      createdBy: insertTask.createdBy,
      dueDate: insertTask.dueDate ? new Date(insertTask.dueDate) : null,
      createdAt: new Date(),
      updatedAt: new Date(),
      relatedMessageId: insertTask.relatedMessageId || null,
      chatType: insertTask.chatType || "general",
    };
    this.tasks.set(id, task);
    return task;
  }

  async getTasks(chatType?: string, userId?: string): Promise<TaskWithUsers[]> {
    const tasksList = Array.from(this.tasks.values());
    const filtered = tasksList.filter(task => {
      if (chatType && task.chatType !== chatType) return false;
      if (userId && task.assignedTo !== userId && task.createdBy !== userId) return false;
      return true;
    });

    return filtered.map(task => ({
      ...task,
      assignedToUser: task.assignedTo ? this.users.get(task.assignedTo) : undefined,
      createdByUser: task.createdBy ? this.users.get(task.createdBy) : undefined,
    }));
  }

  async getTask(id: string): Promise<TaskWithUsers | undefined> {
    const task = this.tasks.get(id);
    if (!task) return undefined;

    return {
      ...task,
      assignedToUser: task.assignedTo ? this.users.get(task.assignedTo) : undefined,
      createdByUser: task.createdBy ? this.users.get(task.createdBy) : undefined,
    };
  }

  async updateTask(id: string, updates: Partial<InsertTask>): Promise<Task> {
    const task = this.tasks.get(id);
    if (!task) throw new Error("Task not found");

    const updatedTask: Task = {
      ...task,
      ...updates,
      updatedAt: new Date(),
      dueDate: updates.dueDate ? new Date(updates.dueDate) : task.dueDate,
    };
    this.tasks.set(id, updatedTask);
    return updatedTask;
  }

  async deleteTask(id: string): Promise<void> {
    this.tasks.delete(id);
  }

  async getTasksByStatus(status: string, chatType?: string): Promise<TaskWithUsers[]> {
    const tasksList = Array.from(this.tasks.values());
    const filtered = tasksList.filter(task => {
      if (task.status !== status) return false;
      if (chatType && task.chatType !== chatType) return false;
      return true;
    });

    return filtered.map(task => ({
      ...task,
      assignedToUser: task.assignedTo ? this.users.get(task.assignedTo) : undefined,
      createdByUser: task.createdBy ? this.users.get(task.createdBy) : undefined,
    }));
  }

  async getTasksByAssignee(assigneeId: string, chatType?: string): Promise<TaskWithUsers[]> {
    const tasksList = Array.from(this.tasks.values());
    const filtered = tasksList.filter(task => {
      if (task.assignedTo !== assigneeId) return false;
      if (chatType && task.chatType !== chatType) return false;
      return true;
    });

    return filtered.map(task => ({
      ...task,
      assignedToUser: task.assignedTo ? this.users.get(task.assignedTo) : undefined,
      createdByUser: task.createdBy ? this.users.get(task.createdBy) : undefined,
    }));
  }

  // Fashion Trends operations
  async createFashionTrend(insertTrend: InsertFashionTrend): Promise<FashionTrend> {
    const id = randomUUID();
    const trend: FashionTrend = {
      ...insertTrend,
      id,
      lastUpdated: new Date(),
      isActive: insertTrend.isActive ?? true,
      relatedKeywords: insertTrend.relatedKeywords || null,
      description: insertTrend.description || null,
    };
    this.fashionTrends.set(id, trend);
    return trend;
  }

  async getFashionTrends(category?: string, limit: number = 50): Promise<FashionTrend[]> {
    let trends = Array.from(this.fashionTrends.values())
      .filter(trend => trend.isActive);
    
    if (category) {
      trends = trends.filter(trend => trend.category === category);
    }
    
    return trends
      .sort((a, b) => b.popularity - a.popularity)
      .slice(0, limit);
  }

  async updateFashionTrend(id: string, updates: Partial<InsertFashionTrend>): Promise<FashionTrend> {
    const trend = this.fashionTrends.get(id);
    if (!trend) {
      throw new Error(`Fashion trend with id ${id} not found`);
    }
    
    const updatedTrend: FashionTrend = {
      ...trend,
      ...updates,
      lastUpdated: new Date(),
    };
    this.fashionTrends.set(id, updatedTrend);
    return updatedTrend;
  }

  async getTrendingItems(limit: number = 10): Promise<FashionTrend[]> {
    return Array.from(this.fashionTrends.values())
      .filter(trend => trend.isActive && trend.popularityChange > 0)
      .sort((a, b) => b.popularityChange - a.popularityChange)
      .slice(0, limit);
  }

  // Design Recommendations operations
  async createDesignRecommendation(insertRec: InsertDesignRecommendation): Promise<DesignRecommendation> {
    const id = randomUUID();
    const recommendation: DesignRecommendation = {
      ...insertRec,
      id,
      createdAt: new Date(),
      isActive: insertRec.isActive ?? true,
      trendId: insertRec.trendId || null,
    };
    this.designRecommendations.set(id, recommendation);
    return recommendation;
  }

  async getDesignRecommendations(designType?: string, limit: number = 20): Promise<DesignRecommendation[]> {
    let recommendations = Array.from(this.designRecommendations.values())
      .filter(rec => rec.isActive);
    
    if (designType) {
      recommendations = recommendations.filter(rec => rec.designType === designType);
    }
    
    return recommendations
      .sort((a, b) => b.priority - a.priority)
      .slice(0, limit);
  }

  async getRecommendationsByType(recommendationType: string, limit: number = 20): Promise<DesignRecommendation[]> {
    return Array.from(this.designRecommendations.values())
      .filter(rec => rec.isActive && rec.recommendationType === recommendationType)
      .sort((a, b) => b.priority - a.priority)
      .slice(0, limit);
  }

  // Design Variations operations
  async createDesignVariation(insertVar: InsertDesignVariation): Promise<DesignVariation> {
    const id = randomUUID();
    const variation: DesignVariation = {
      ...insertVar,
      id,
      createdAt: new Date(),
      popularity: insertVar.popularity || 0,
      modifications: insertVar.modifications || null,
      userId: insertVar.userId || null,
    };
    this.designVariations.set(id, variation);
    return variation;
  }

  async getDesignVariations(originalImageUrl?: string, limit: number = 20): Promise<DesignVariation[]> {
    let variations = Array.from(this.designVariations.values());
    
    if (originalImageUrl) {
      variations = variations.filter(var_ => var_.originalImageUrl === originalImageUrl);
    }
    
    return variations
      .sort((a, b) => {
        const aTime = a.createdAt ? a.createdAt.getTime() : 0;
        const bTime = b.createdAt ? b.createdAt.getTime() : 0;
        return bTime - aTime;
      })
      .slice(0, limit);
  }

  async getVariationsByType(variationType: string, limit: number = 20): Promise<DesignVariation[]> {
    return Array.from(this.designVariations.values())
      .filter(var_ => var_.variationType === variationType)
      .sort((a, b) => {
        const aPop = a.popularity || 0;
        const bPop = b.popularity || 0;
        return bPop - aPop;
      })
      .slice(0, limit);
  }

  async updateVariationPopularity(id: string, popularity: number): Promise<DesignVariation> {
    const variation = this.designVariations.get(id);
    if (!variation) {
      throw new Error(`Design variation with id ${id} not found`);
    }
    
    variation.popularity = popularity;
    this.designVariations.set(id, variation);
    return variation;
  }
}

// PostgreSQL Storage Implementation
export class PostgresStorage implements IStorage {
  private db: ReturnType<typeof drizzle>;

  constructor() {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL environment variable is required");
    }
    const sql = neon(process.env.DATABASE_URL);
    this.db = drizzle(sql);
  }

  async getUser(id: string): Promise<User | undefined> {
    const result = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return result[0];
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const result = await this.db.select().from(users).where(eq(users.username, username)).limit(1);
    return result[0];
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const result = await this.db.insert(users).values(insertUser).returning();
    return result[0];
  }

  async updateUserOnlineStatus(id: string, isOnline: boolean): Promise<void> {
    await this.db.update(users)
      .set({ isOnline, lastSeen: new Date() })
      .where(eq(users.id, id));
  }

  async updateUserInteractions(id: string): Promise<void> {
    await this.db.update(users).set({ 
      totalInteractions: sql`${users.totalInteractions} + 1`
    }).where(eq(users.id, id));
  }

  async getAllUsers(): Promise<User[]> {
    return await this.db.select().from(users);
  }

  async createMessage(insertMessage: InsertMessage): Promise<Message> {
    const result = await this.db.insert(messages).values(insertMessage).returning();
    return result[0];
  }

  async getMessages(limit: number = 50, chatType: string = "general", userId?: string): Promise<MessageWithUser[]> {
    let baseQuery = this.db
      .select({
        id: messages.id,
        content: messages.content,
        userId: messages.userId,
        isAI: messages.isAI,
        timestamp: messages.timestamp,
        isTyping: messages.isTyping,
        chatType: messages.chatType,
        privateChatUserId: messages.privateChatUserId,
        attachments: messages.attachments,
        attachmentTypes: messages.attachmentTypes,
        attachmentNames: messages.attachmentNames,
        originalImageUrl: messages.originalImageUrl,
        editPrompt: messages.editPrompt,
        user: {
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          role: users.role,
          avatar: users.avatar,
          isOnline: users.isOnline,
          lastSeen: users.lastSeen,
        }
      })
      .from(messages)
      .leftJoin(users, eq(messages.userId, users.id));

    let conditions = [eq(messages.isTyping, false)];

    if (chatType === "private" && userId) {
      conditions.push(eq(messages.chatType, "private"));
      conditions.push(eq(messages.privateChatUserId, userId));
    } else if (chatType === "design") {
      conditions.push(eq(messages.chatType, "design"));
    } else {
      conditions.push(eq(messages.chatType, "general"));
    }

    const result = await baseQuery
      .where(and(...conditions))
      .orderBy(desc(messages.timestamp))
      .limit(limit);

    return result.reverse().map(row => ({
      id: row.id,
      content: row.content,
      userId: row.userId,
      isAI: row.isAI,
      timestamp: row.timestamp,
      isTyping: row.isTyping,
      chatType: row.chatType,
      privateChatUserId: row.privateChatUserId,
      attachments: row.attachments,
      attachmentTypes: row.attachmentTypes,
      attachmentNames: row.attachmentNames,
      originalImageUrl: row.originalImageUrl,
      editPrompt: row.editPrompt,
      user: row.user?.id ? row.user as User : undefined
    }));
  }

  async updateMessage(id: string, updates: Partial<InsertMessage>): Promise<void> {
    await this.db.update(messages)
      .set(updates)
      .where(eq(messages.id, id));
  }

  async updateMessageTyping(userId: string, isTyping: boolean): Promise<void> {
    // Remove existing typing messages for this user
    await this.db.delete(messages).where(and(
      eq(messages.userId, userId),
      eq(messages.isTyping, true)
    ));

    // Add new typing message if typing
    if (isTyping) {
      await this.db.insert(messages).values({
        content: "",
        userId,
        isAI: false,
        isTyping: true,
        chatType: "general",
        privateChatUserId: null,
      });
    }
  }

  async deleteTypingMessages(): Promise<void> {
    await this.db.delete(messages).where(eq(messages.isTyping, true));
  }

  async clearAll(): Promise<void> {
    await this.db.delete(messages);
    await this.db.delete(users);
  }

  async clearMessagesByChatType(chatType: string, userId?: string): Promise<void> {
    if (chatType === "private" && userId) {
      await this.db.delete(messages).where(and(
        eq(messages.chatType, "private"),
        eq(messages.privateChatUserId, userId)
      ));
    } else if (chatType === "design") {
      await this.db.delete(messages).where(eq(messages.chatType, "design"));
    } else if (chatType === "general") {
      await this.db.delete(messages).where(eq(messages.chatType, "general"));
    }
  }

  // AI Memory operations for PostgreSQL
  async getMessageCount(chatType: string, userId?: string): Promise<number> {
    let conditions = [eq(messages.isTyping, false)];
    
    if (chatType === "private" && userId) {
      conditions.push(eq(messages.chatType, "private"));
      conditions.push(eq(messages.privateChatUserId, userId));
    } else if (chatType === "design") {
      conditions.push(eq(messages.chatType, "design"));
    } else {
      conditions.push(eq(messages.chatType, "general"));
    }

    const result = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(messages)
      .where(and(...conditions));

    return Number(result[0]?.count || 0);
  }

  async createSummary(insertSummary: InsertSummary): Promise<ConversationSummary> {
    const result = await this.db.insert(conversationSummaries).values({
      ...insertSummary,
      userId: insertSummary.userId || null
    }).returning();
    return result[0];
  }

  async getSummaries(chatType: string, userId?: string, limit: number = 10): Promise<ConversationSummary[]> {
    let conditions = [eq(conversationSummaries.chatType, chatType)];
    
    if (chatType === "private" && userId) {
      conditions.push(eq(conversationSummaries.userId, userId));
    }

    return await this.db
      .select()
      .from(conversationSummaries)
      .where(and(...conditions))
      .orderBy(desc(conversationSummaries.createdAt))
      .limit(limit);
  }

  async getMessagesForSummary(chatType: string, startIndex: number, endIndex: number, userId?: string): Promise<MessageWithUser[]> {
    let baseQuery = this.db
      .select({
        id: messages.id,
        content: messages.content,
        userId: messages.userId,
        isAI: messages.isAI,
        timestamp: messages.timestamp,
        isTyping: messages.isTyping,
        chatType: messages.chatType,
        privateChatUserId: messages.privateChatUserId,
        attachments: messages.attachments,
        attachmentTypes: messages.attachmentTypes,
        attachmentNames: messages.attachmentNames,
        originalImageUrl: messages.originalImageUrl,
        editPrompt: messages.editPrompt,
        user: {
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          role: users.role,
          avatar: users.avatar,
          isOnline: users.isOnline,
          lastSeen: users.lastSeen,
        }
      })
      .from(messages)
      .leftJoin(users, eq(messages.userId, users.id));

    let conditions = [eq(messages.isTyping, false)];

    if (chatType === "private" && userId) {
      conditions.push(eq(messages.chatType, "private"));
      conditions.push(eq(messages.privateChatUserId, userId));
    } else if (chatType === "design") {
      conditions.push(eq(messages.chatType, "design"));
    } else {
      conditions.push(eq(messages.chatType, "general"));
    }

    const result = await baseQuery
      .where(and(...conditions))
      .orderBy(messages.timestamp)
      .offset(startIndex)
      .limit(endIndex - startIndex + 1);

    return result.map(row => ({
      id: row.id,
      content: row.content,
      userId: row.userId,
      isAI: row.isAI,
      timestamp: row.timestamp,
      isTyping: row.isTyping,
      chatType: row.chatType,
      privateChatUserId: row.privateChatUserId,
      attachments: row.attachments,
      attachmentTypes: row.attachmentTypes,
      attachmentNames: row.attachmentNames,
      originalImageUrl: row.originalImageUrl,
      editPrompt: row.editPrompt,
      user: row.user?.id ? row.user as User : undefined
    }));
  }

  async getLastSummaryIndex(chatType: string, userId?: string): Promise<number> {
    const summaries = await this.getSummaries(chatType, userId, 1);
    return summaries.length > 0 ? summaries[0].endMessageIndex : 0;
  }

  // Task operations for PostgreSQL
  async createTask(insertTask: InsertTask): Promise<Task> {
    const result = await this.db.insert(tasks).values({
      ...insertTask,
      dueDate: insertTask.dueDate ? new Date(insertTask.dueDate) : null,
    }).returning();
    return result[0];
  }

  async getTasks(chatType?: string, userId?: string): Promise<TaskWithUsers[]> {
    let conditions: any[] = [];
    
    if (chatType) {
      conditions.push(eq(tasks.chatType, chatType));
    }
    
    if (userId) {
      conditions.push(
        sql`(${tasks.assignedTo} = ${userId} OR ${tasks.createdBy} = ${userId})`
      );
    }

    const result = await this.db
      .select({
        id: tasks.id,
        title: tasks.title,
        description: tasks.description,
        status: tasks.status,
        priority: tasks.priority,
        assignedTo: tasks.assignedTo,
        createdBy: tasks.createdBy,
        dueDate: tasks.dueDate,
        createdAt: tasks.createdAt,
        updatedAt: tasks.updatedAt,
        relatedMessageId: tasks.relatedMessageId,
        chatType: tasks.chatType,
        assignedToUser: {
          id: sql`assigned_user.id`,
          username: sql`assigned_user.username`,
          displayName: sql`assigned_user.display_name`,
          role: sql`assigned_user.role`,
          avatar: sql`assigned_user.avatar`,
          isOnline: sql`assigned_user.is_online`,
          lastSeen: sql`assigned_user.last_seen`,
        },
        createdByUser: {
          id: sql`created_user.id`,
          username: sql`created_user.username`,
          displayName: sql`created_user.display_name`,
          role: sql`created_user.role`,
          avatar: sql`created_user.avatar`,
          isOnline: sql`created_user.is_online`,
          lastSeen: sql`created_user.last_seen`,
        }
      })
      .from(tasks)
      .leftJoin(sql`${users} as assigned_user`, eq(tasks.assignedTo, sql`assigned_user.id`))
      .leftJoin(sql`${users} as created_user`, eq(tasks.createdBy, sql`created_user.id`))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(tasks.createdAt));

    return result.map(row => ({
      id: row.id,
      title: row.title,
      description: row.description,
      status: row.status,
      priority: row.priority,
      assignedTo: row.assignedTo,
      createdBy: row.createdBy,
      dueDate: row.dueDate,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      relatedMessageId: row.relatedMessageId,
      chatType: row.chatType,
      assignedToUser: row.assignedToUser.id ? row.assignedToUser as User : undefined,
      createdByUser: row.createdByUser.id ? row.createdByUser as User : undefined,
    }));
  }

  async getTask(id: string): Promise<TaskWithUsers | undefined> {
    const result = await this.db
      .select({
        id: tasks.id,
        title: tasks.title,
        description: tasks.description,
        status: tasks.status,
        priority: tasks.priority,
        assignedTo: tasks.assignedTo,
        createdBy: tasks.createdBy,
        dueDate: tasks.dueDate,
        createdAt: tasks.createdAt,
        updatedAt: tasks.updatedAt,
        relatedMessageId: tasks.relatedMessageId,
        chatType: tasks.chatType,
        assignedToUser: {
          id: sql`assigned_user.id`,
          username: sql`assigned_user.username`,
          displayName: sql`assigned_user.display_name`,
          role: sql`assigned_user.role`,
          avatar: sql`assigned_user.avatar`,
          isOnline: sql`assigned_user.is_online`,
          lastSeen: sql`assigned_user.last_seen`,
        },
        createdByUser: {
          id: sql`created_user.id`,
          username: sql`created_user.username`,
          displayName: sql`created_user.display_name`,
          role: sql`created_user.role`,
          avatar: sql`created_user.avatar`,
          isOnline: sql`created_user.is_online`,
          lastSeen: sql`created_user.last_seen`,
        }
      })
      .from(tasks)
      .leftJoin(sql`${users} as assigned_user`, eq(tasks.assignedTo, sql`assigned_user.id`))
      .leftJoin(sql`${users} as created_user`, eq(tasks.createdBy, sql`created_user.id`))
      .where(eq(tasks.id, id))
      .limit(1);

    if (result.length === 0) return undefined;

    const row = result[0];
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      status: row.status,
      priority: row.priority,
      assignedTo: row.assignedTo,
      createdBy: row.createdBy,
      dueDate: row.dueDate,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      relatedMessageId: row.relatedMessageId,
      chatType: row.chatType,
      assignedToUser: row.assignedToUser.id ? row.assignedToUser as User : undefined,
      createdByUser: row.createdByUser.id ? row.createdByUser as User : undefined,
    };
  }

  async updateTask(id: string, updates: Partial<InsertTask>): Promise<Task> {
    const result = await this.db
      .update(tasks)
      .set({
        ...updates,
        updatedAt: new Date(),
        dueDate: updates.dueDate ? new Date(updates.dueDate) : undefined,
      })
      .where(eq(tasks.id, id))
      .returning();

    if (result.length === 0) throw new Error("Task not found");
    return result[0];
  }

  async deleteTask(id: string): Promise<void> {
    await this.db.delete(tasks).where(eq(tasks.id, id));
  }

  async getTasksByStatus(status: string, chatType?: string): Promise<TaskWithUsers[]> {
    let conditions = [eq(tasks.status, status)];
    
    if (chatType) {
      conditions.push(eq(tasks.chatType, chatType));
    }

    const result = await this.db
      .select({
        id: tasks.id,
        title: tasks.title,
        description: tasks.description,
        status: tasks.status,
        priority: tasks.priority,
        assignedTo: tasks.assignedTo,
        createdBy: tasks.createdBy,
        dueDate: tasks.dueDate,
        createdAt: tasks.createdAt,
        updatedAt: tasks.updatedAt,
        relatedMessageId: tasks.relatedMessageId,
        chatType: tasks.chatType,
        assignedToUser: {
          id: sql`assigned_user.id`,
          username: sql`assigned_user.username`,
          displayName: sql`assigned_user.display_name`,
          role: sql`assigned_user.role`,
          avatar: sql`assigned_user.avatar`,
          isOnline: sql`assigned_user.is_online`,
          lastSeen: sql`assigned_user.last_seen`,
        },
        createdByUser: {
          id: sql`created_user.id`,
          username: sql`created_user.username`,
          displayName: sql`created_user.display_name`,
          role: sql`created_user.role`,
          avatar: sql`created_user.avatar`,
          isOnline: sql`created_user.is_online`,
          lastSeen: sql`created_user.last_seen`,
        }
      })
      .from(tasks)
      .leftJoin(sql`${users} as assigned_user`, eq(tasks.assignedTo, sql`assigned_user.id`))
      .leftJoin(sql`${users} as created_user`, eq(tasks.createdBy, sql`created_user.id`))
      .where(and(...conditions))
      .orderBy(desc(tasks.createdAt));

    return result.map(row => ({
      id: row.id,
      title: row.title,
      description: row.description,
      status: row.status,
      priority: row.priority,
      assignedTo: row.assignedTo,
      createdBy: row.createdBy,
      dueDate: row.dueDate,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      relatedMessageId: row.relatedMessageId,
      chatType: row.chatType,
      assignedToUser: row.assignedToUser.id ? row.assignedToUser as User : undefined,
      createdByUser: row.createdByUser.id ? row.createdByUser as User : undefined,
    }));
  }

  async getTasksByAssignee(assigneeId: string, chatType?: string): Promise<TaskWithUsers[]> {
    let conditions = [eq(tasks.assignedTo, assigneeId)];
    
    if (chatType) {
      conditions.push(eq(tasks.chatType, chatType));
    }

    const result = await this.db
      .select({
        id: tasks.id,
        title: tasks.title,
        description: tasks.description,
        status: tasks.status,
        priority: tasks.priority,
        assignedTo: tasks.assignedTo,
        createdBy: tasks.createdBy,
        dueDate: tasks.dueDate,
        createdAt: tasks.createdAt,
        updatedAt: tasks.updatedAt,
        relatedMessageId: tasks.relatedMessageId,
        chatType: tasks.chatType,
        assignedToUser: {
          id: sql`assigned_user.id`,
          username: sql`assigned_user.username`,
          displayName: sql`assigned_user.display_name`,
          role: sql`assigned_user.role`,
          avatar: sql`assigned_user.avatar`,
          isOnline: sql`assigned_user.is_online`,
          lastSeen: sql`assigned_user.last_seen`,
        },
        createdByUser: {
          id: sql`created_user.id`,
          username: sql`created_user.username`,
          displayName: sql`created_user.display_name`,
          role: sql`created_user.role`,
          avatar: sql`created_user.avatar`,
          isOnline: sql`created_user.is_online`,
          lastSeen: sql`created_user.last_seen`,
        }
      })
      .from(tasks)
      .leftJoin(sql`${users} as assigned_user`, eq(tasks.assignedTo, sql`assigned_user.id`))
      .leftJoin(sql`${users} as created_user`, eq(tasks.createdBy, sql`created_user.id`))
      .where(and(...conditions))
      .orderBy(desc(tasks.createdAt));

    return result.map(row => ({
      id: row.id,
      title: row.title,
      description: row.description,
      status: row.status,
      priority: row.priority,
      assignedTo: row.assignedTo,
      createdBy: row.createdBy,
      dueDate: row.dueDate,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      relatedMessageId: row.relatedMessageId,
      chatType: row.chatType,
      assignedToUser: row.assignedToUser.id ? row.assignedToUser as User : undefined,
      createdByUser: row.createdByUser.id ? row.createdByUser as User : undefined,
    }));
  }

  // Fashion Trends operations
  async createFashionTrend(insertTrend: InsertFashionTrend): Promise<FashionTrend> {
    const result = await this.db
      .insert(fashionTrends)
      .values(insertTrend)
      .returning();
    return result[0];
  }

  async getFashionTrends(category?: string, limit: number = 50): Promise<FashionTrend[]> {
    const conditions = [eq(fashionTrends.isActive, true)];
    
    if (category) {
      conditions.push(eq(fashionTrends.category, category));
    }
    
    return await this.db
      .select()
      .from(fashionTrends)
      .where(and(...conditions))
      .orderBy(desc(fashionTrends.popularity))
      .limit(limit);
  }

  async updateFashionTrend(id: string, updates: Partial<InsertFashionTrend>): Promise<FashionTrend> {
    const result = await this.db
      .update(fashionTrends)
      .set({
        ...updates,
        lastUpdated: new Date(),
      })
      .where(eq(fashionTrends.id, id))
      .returning();

    if (result.length === 0) throw new Error("Fashion trend not found");
    return result[0];
  }

  async getTrendingItems(limit: number = 10): Promise<FashionTrend[]> {
    return await this.db
      .select()
      .from(fashionTrends)
      .where(and(
        eq(fashionTrends.isActive, true),
        sql`${fashionTrends.popularityChange} > 0`
      ))
      .orderBy(desc(fashionTrends.popularityChange))
      .limit(limit);
  }

  // Design Recommendations operations
  async createDesignRecommendation(insertRec: InsertDesignRecommendation): Promise<DesignRecommendation> {
    const result = await this.db
      .insert(designRecommendations)
      .values(insertRec)
      .returning();
    return result[0];
  }

  async getDesignRecommendations(designType?: string, limit: number = 20): Promise<DesignRecommendation[]> {
    const conditions = [eq(designRecommendations.isActive, true)];
    
    if (designType) {
      conditions.push(eq(designRecommendations.designType, designType));
    }
    
    return await this.db
      .select()
      .from(designRecommendations)
      .where(and(...conditions))
      .orderBy(desc(designRecommendations.priority))
      .limit(limit);
  }

  async getRecommendationsByType(recommendationType: string, limit: number = 20): Promise<DesignRecommendation[]> {
    return await this.db
      .select()
      .from(designRecommendations)
      .where(and(
        eq(designRecommendations.isActive, true),
        eq(designRecommendations.recommendationType, recommendationType)
      ))
      .orderBy(desc(designRecommendations.priority))
      .limit(limit);
  }

  // Design Variations operations
  async createDesignVariation(insertVar: InsertDesignVariation): Promise<DesignVariation> {
    const result = await this.db
      .insert(designVariations)
      .values(insertVar)
      .returning();
    return result[0];
  }

  async getDesignVariations(originalImageUrl?: string, limit: number = 20): Promise<DesignVariation[]> {
    const conditions = [];
    
    if (originalImageUrl) {
      conditions.push(eq(designVariations.originalImageUrl, originalImageUrl));
    }
    
    const query = this.db
      .select()
      .from(designVariations)
      .orderBy(desc(designVariations.createdAt))
      .limit(limit);
    
    return conditions.length > 0 
      ? await query.where(and(...conditions))
      : await query;
  }

  async getVariationsByType(variationType: string, limit: number = 20): Promise<DesignVariation[]> {
    return await this.db
      .select()
      .from(designVariations)
      .where(eq(designVariations.variationType, variationType))
      .orderBy(desc(designVariations.popularity))
      .limit(limit);
  }

  async updateVariationPopularity(id: string, popularity: number): Promise<DesignVariation> {
    const result = await this.db
      .update(designVariations)
      .set({ popularity })
      .where(eq(designVariations.id, id))
      .returning();

    if (result.length === 0) throw new Error("Design variation not found");
    return result[0];
  }
}

// Use PostgreSQL storage in production or if DATABASE_URL is available
export const storage = process.env.DATABASE_URL 
  ? new PostgresStorage() 
  : new MemStorage();
