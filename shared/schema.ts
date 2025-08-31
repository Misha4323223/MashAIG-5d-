import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, boolean, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("chat_users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  role: text("role").notNull(),
  avatar: text("avatar"),
  isOnline: boolean("is_online").default(false),
  lastSeen: timestamp("last_seen"),
  // User personalization fields
  favoriteStyles: text("favorite_styles").array(),
  communicationStyle: text("communication_style").default("standard"), // formal, casual, standard
  totalInteractions: integer("total_interactions").default(0),
});

export const messages = pgTable("chat_messages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  content: text("content").notNull(),
  userId: varchar("user_id").references(() => users.id),
  isAI: boolean("is_ai").default(false),
  timestamp: timestamp("timestamp").defaultNow(),
  isTyping: boolean("is_typing").default(false),
  chatType: text("chat_type").default("general"), // "general", "private", or "design"
  privateChatUserId: varchar("private_chat_user_id").references(() => users.id), // For private AI chats
  attachments: text("attachments").array(), // Array of file URLs/paths
  attachmentTypes: text("attachment_types").array(), // Array of file types (image, video, audio, document)
  attachmentNames: text("attachment_names").array(), // Array of original file names
  originalImageUrl: text("original_image_url"), // URL of original image if this is an edited version
  editPrompt: text("edit_prompt"), // The editing prompt used to create this version
});

export const conversationSummaries = pgTable("conversation_summaries", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  chatType: text("chat_type").notNull(), // "general", "private", or "design"
  userId: varchar("user_id").references(() => users.id), // For private chats
  startMessageIndex: integer("start_message_index").notNull(), // Starting message number
  endMessageIndex: integer("end_message_index").notNull(), // Ending message number
  summary: text("summary").notNull(), // AI-generated summary
  messageCount: integer("message_count").notNull(), // Number of messages in this summary
  createdAt: timestamp("created_at").defaultNow(),
});

export const tasks = pgTable("tasks", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  title: text("title").notNull(),
  description: text("description"),
  status: text("status").notNull().default("pending"), // pending, in_progress, on_review, completed, cancelled
  priority: text("priority").default("medium"), // low, medium, high, urgent
  assignedTo: varchar("assigned_to").references(() => users.id),
  createdBy: varchar("created_by").references(() => users.id).notNull(),
  dueDate: timestamp("due_date"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  relatedMessageId: varchar("related_message_id").references(() => messages.id), // Link to original message if created from chat
  chatType: text("chat_type").default("general"), // Which chat the task belongs to: "general", "private", or "design"
});

// Fashion trends analysis table
export const fashionTrends = pgTable("fashion_trends", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  category: text("category").notNull(), // color, silhouette, material, style, pattern
  trendName: text("trend_name").notNull(),
  popularity: integer("popularity").notNull(), // 0-100 score
  popularityChange: integer("popularity_change").notNull(), // percentage change
  seasonRelevance: text("season_relevance").notNull(), // spring, summer, fall, winter, all
  targetDemographic: text("target_demographic").notNull(), // youth, adult, all
  relatedKeywords: text("related_keywords").array(),
  description: text("description"),
  source: text("source").notNull(), // market_analysis, social_media, sales_data
  lastUpdated: timestamp("last_updated").defaultNow(),
  isActive: boolean("is_active").default(true),
});

// Design recommendations table
export const designRecommendations = pgTable("design_recommendations", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  designType: text("design_type").notNull(), // tshirt, hoodie, pants, etc.
  recommendationType: text("recommendation_type").notNull(), // aesthetic, functional, commercial, trending
  title: text("title").notNull(),
  description: text("description").notNull(),
  impact: text("impact").notNull(), // high, medium, low
  priority: integer("priority").notNull(), // 1-10 score
  trendId: varchar("trend_id").references(() => fashionTrends.id),
  implementationDifficulty: text("implementation_difficulty").notNull(), // easy, medium, hard
  costImpact: text("cost_impact").notNull(), // increase, neutral, decrease
  targetAudience: text("target_audience").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  isActive: boolean("is_active").default(true),
});

// Design variations history
export const designVariations = pgTable("design_variations", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  originalImageUrl: text("original_image_url").notNull(),
  variationImageUrl: text("variation_image_url").notNull(),
  variationType: text("variation_type").notNull(), // color, silhouette, pattern, functional, seasonal
  modifications: text("modifications").array(), // List of specific changes made
  generationPrompt: text("generation_prompt").notNull(),
  userId: varchar("user_id").references(() => users.id),
  designType: text("design_type").notNull(),
  popularity: integer("popularity").default(0), // User rating/likes
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertUserSchema = createInsertSchema(users).omit({
  id: true,
  lastSeen: true,
  totalInteractions: true, // Auto-managed
}).extend({
  favoriteStyles: z.array(z.string()).optional(),
  communicationStyle: z.enum(["formal", "casual", "standard"]).optional(),
});

export const insertMessageSchema = createInsertSchema(messages).omit({
  id: true,
  timestamp: true,
}).extend({
  attachments: z.array(z.string()).optional(),
  attachmentTypes: z.array(z.string()).optional(),
  attachmentNames: z.array(z.string()).optional(),
  originalImageUrl: z.string().optional(),
  editPrompt: z.string().optional(),
});

export const insertSummarySchema = createInsertSchema(conversationSummaries).omit({
  id: true,
  createdAt: true,
});

export const insertTaskSchema = createInsertSchema(tasks).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  status: z.enum(["pending", "in_progress", "on_review", "completed", "cancelled"]).optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  dueDate: z.string().datetime().optional(),
});

export const insertFashionTrendSchema = createInsertSchema(fashionTrends).omit({
  id: true,
  lastUpdated: true,
}).extend({
  relatedKeywords: z.array(z.string()).optional(),
  category: z.enum(["color", "silhouette", "material", "style", "pattern"]),
  seasonRelevance: z.enum(["spring", "summer", "fall", "winter", "all"]),
  targetDemographic: z.enum(["youth", "adult", "all"]),
  source: z.enum(["market_analysis", "social_media", "sales_data"]),
});

export const insertDesignRecommendationSchema = createInsertSchema(designRecommendations).omit({
  id: true,
  createdAt: true,
}).extend({
  recommendationType: z.enum(["aesthetic", "functional", "commercial", "trending"]),
  impact: z.enum(["high", "medium", "low"]),
  implementationDifficulty: z.enum(["easy", "medium", "hard"]),
  costImpact: z.enum(["increase", "neutral", "decrease"]),
});

export const insertDesignVariationSchema = createInsertSchema(designVariations).omit({
  id: true,
  createdAt: true,
}).extend({
  modifications: z.array(z.string()).optional(),
  variationType: z.enum(["color", "silhouette", "pattern", "functional", "seasonal"]),
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type InsertMessage = z.infer<typeof insertMessageSchema>;
export type Message = typeof messages.$inferSelect;
export type InsertSummary = z.infer<typeof insertSummarySchema>;
export type ConversationSummary = typeof conversationSummaries.$inferSelect;
export type InsertTask = z.infer<typeof insertTaskSchema>;
export type Task = typeof tasks.$inferSelect;
export type InsertFashionTrend = z.infer<typeof insertFashionTrendSchema>;
export type FashionTrend = typeof fashionTrends.$inferSelect;
export type InsertDesignRecommendation = z.infer<typeof insertDesignRecommendationSchema>;
export type DesignRecommendation = typeof designRecommendations.$inferSelect;
export type InsertDesignVariation = z.infer<typeof insertDesignVariationSchema>;
export type DesignVariation = typeof designVariations.$inferSelect;

export type MessageWithUser = Message & {
  user?: User;
};

export type TaskWithUsers = Task & {
  assignedToUser?: User;
  createdByUser?: User;
};
