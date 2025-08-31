import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { TaskWithUsers, InsertTask } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";

export function useTasks(chatType?: string, userId?: string) {
  const queryClient = useQueryClient();

  // Fetch tasks
  const { data: tasks = [], isLoading, error } = useQuery<TaskWithUsers[]>({
    queryKey: ["/api/tasks", chatType, userId],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (chatType) params.append("chatType", chatType);
      if (userId) params.append("userId", userId);
      
      const response = await fetch(`/api/tasks?${params.toString()}`);
      if (!response.ok) throw new Error("Failed to fetch tasks");
      return response.json();
    },
  });

  // Create task mutation
  const createTaskMutation = useMutation({
    mutationFn: async (taskData: InsertTask) => {
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(taskData),
      });
      if (!response.ok) throw new Error("Failed to create task");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
    },
  });

  // Update task mutation
  const updateTaskMutation = useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Partial<InsertTask> }) => {
      const response = await fetch(`/api/tasks/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(updates),
      });
      if (!response.ok) throw new Error("Failed to update task");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
    },
  });

  // Delete task mutation
  const deleteTaskMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetch(`/api/tasks/${id}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("Failed to delete task");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
    },
  });

  // Helper functions
  const createTask = (taskData: InsertTask) => {
    createTaskMutation.mutate(taskData);
  };

  const updateTask = (id: string, updates: Partial<InsertTask>) => {
    updateTaskMutation.mutate({ id, updates });
  };

  const deleteTask = (id: string) => {
    deleteTaskMutation.mutate(id);
  };

  const updateTaskStatus = (id: string, status: "pending" | "in_progress" | "on_review" | "completed" | "cancelled") => {
    updateTask(id, { status });
  };

  // Statistics
  const taskStats = {
    total: tasks.length,
    pending: tasks.filter(task => task.status === "pending").length,
    inProgress: tasks.filter(task => task.status === "in_progress").length,
    onReview: tasks.filter(task => task.status === "on_review").length,
    completed: tasks.filter(task => task.status === "completed").length,
  };

  return {
    tasks,
    isLoading,
    error,
    createTask,
    updateTask,
    deleteTask,
    updateTaskStatus,
    taskStats,
    isCreating: createTaskMutation.isPending,
    isUpdating: updateTaskMutation.isPending,
    isDeleting: deleteTaskMutation.isPending,
  };
}