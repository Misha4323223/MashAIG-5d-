import { useState } from "react";
import { User } from "@shared/schema";
import { useTasks } from "@/hooks/use-tasks";
import TaskItem from "./task-item";
import CreateTaskForm from "./create-task-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CheckSquare, Clock, AlertCircle, CheckCircle2 } from "lucide-react";

interface TaskPanelProps {
  users: User[];
  currentUser: User | null;
  chatType: string;
}

export default function TaskPanel({ users, currentUser, chatType }: TaskPanelProps) {
  const { 
    tasks, 
    isLoading, 
    createTask, 
    updateTask,
    updateTaskStatus, 
    deleteTask, 
    taskStats,
    isCreating,
    isUpdating
  } = useTasks();

  const [activeTab, setActiveTab] = useState("all");

  const getFilteredTasks = (filter: string) => {
    switch (filter) {
      case "pending":
        return tasks.filter(task => task.status === "pending");
      case "in_progress":
        return tasks.filter(task => task.status === "in_progress");
      case "on_review":
        return tasks.filter(task => task.status === "on_review");
      case "completed":
        return tasks.filter(task => task.status === "completed");
      case "my_tasks":
        return tasks.filter(task => 
          task.assignedTo === currentUser?.id || task.createdBy === currentUser?.id
        );
      default:
        return tasks;
    }
  };

  if (isLoading) {
    return (
      <Card className="holographic border-cyan-500/30">
        <CardContent className="p-6">
          <div className="text-cyan-300 text-center">Загрузка задач...</div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="holographic border-cyan-500/30" data-testid="task-panel">
      <CardHeader className="pb-4">
        <div className="flex items-center justify-between">
          <CardTitle className="text-cyan-100 flex items-center space-x-2">
            <CheckSquare className="h-5 w-5" />
            <span>Задачи команды</span>
          </CardTitle>
          <div className="flex space-x-2">
            <Badge variant="outline" className="text-xs border-cyan-500/50 text-cyan-300">
              {taskStats.total} всего
            </Badge>
            <Badge variant="outline" className="text-xs border-blue-500/50 text-blue-300">
              {taskStats.inProgress} в работе
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <CreateTaskForm
          users={users}
          currentUser={currentUser}
          chatType={chatType}
          onCreateTask={createTask}
          isCreating={isCreating}
        />

        <Tabs value={activeTab} onValueChange={setActiveTab} data-testid="task-tabs">
          <TabsList className="grid grid-cols-5 w-full bg-black/50 border-cyan-500/30">
            <TabsTrigger value="all" className="text-xs" data-testid="tab-all">
              Все ({taskStats.total})
            </TabsTrigger>
            <TabsTrigger value="pending" className="text-xs" data-testid="tab-pending">
              <Clock className="h-3 w-3 mr-1" />
              {taskStats.pending}
            </TabsTrigger>
            <TabsTrigger value="in_progress" className="text-xs" data-testid="tab-in-progress">
              <AlertCircle className="h-3 w-3 mr-1" />
              {taskStats.inProgress}
            </TabsTrigger>
            <TabsTrigger value="completed" className="text-xs" data-testid="tab-completed">
              <CheckCircle2 className="h-3 w-3 mr-1" />
              {taskStats.completed}
            </TabsTrigger>
            <TabsTrigger value="my_tasks" className="text-xs" data-testid="tab-my-tasks">
              Мои
            </TabsTrigger>
          </TabsList>

          <TabsContent value={activeTab} className="mt-4">
            <div className="space-y-2 max-h-96 overflow-y-auto" data-testid="task-list">
              {getFilteredTasks(activeTab).length === 0 ? (
                <div className="text-center py-8 text-cyan-400">
                  <CheckSquare className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>
                    {activeTab === "all" 
                      ? "Пока нет задач. Создайте первую задачу для команды!"
                      : "Нет задач в этой категории"
                    }
                  </p>
                </div>
              ) : (
                getFilteredTasks(activeTab).map((task) => (
                  <TaskItem
                    key={task.id}
                    task={task}
                    users={users}
                    currentUser={currentUser}
                    onUpdateStatus={updateTaskStatus}
                    onUpdateTask={updateTask}
                    onDelete={deleteTask}
                    isUpdating={isUpdating}
                  />
                ))
              )}
            </div>
          </TabsContent>
        </Tabs>

        {/* Task Statistics */}
        <div className="grid grid-cols-4 gap-2 pt-4 border-t border-cyan-500/30">
          <div className="text-center">
            <div className="text-xs text-cyan-400">Ожидают</div>
            <div className="text-lg font-bold text-gray-300">{taskStats.pending}</div>
          </div>
          <div className="text-center">
            <div className="text-xs text-cyan-400">В работе</div>
            <div className="text-lg font-bold text-blue-300">{taskStats.inProgress}</div>
          </div>
          <div className="text-center">
            <div className="text-xs text-cyan-400">На проверке</div>
            <div className="text-lg font-bold text-yellow-300">{taskStats.onReview}</div>
          </div>
          <div className="text-center">
            <div className="text-xs text-cyan-400">Выполнено</div>
            <div className="text-lg font-bold text-green-300">{taskStats.completed}</div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}