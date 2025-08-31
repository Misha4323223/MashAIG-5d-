import { useState } from "react";
import { TaskWithUsers, User, InsertTask } from "@shared/schema";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Calendar, CheckCircle2, Circle, Clock, MoreVertical, Trash2, User as UserIcon, Edit } from "lucide-react";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import StatusQuickChange from "./status-quick-change";
import EditTaskForm from "./edit-task-form";

interface TaskItemProps {
  task: TaskWithUsers;
  users: User[];
  currentUser: User | null;
  onUpdateStatus: (id: string, status: "pending" | "in_progress" | "on_review" | "completed" | "cancelled") => void;
  onUpdateTask: (id: string, updates: Partial<InsertTask>) => void;
  onDelete: (id: string) => void;
  isUpdating: boolean;
}

export default function TaskItem({ 
  task, 
  users, 
  currentUser, 
  onUpdateStatus, 
  onUpdateTask, 
  onDelete, 
  isUpdating 
}: TaskItemProps) {
  const [isEditOpen, setIsEditOpen] = useState(false);

  const handleStatusChange = (newStatus: "pending" | "in_progress" | "on_review" | "completed" | "cancelled") => {
    onUpdateStatus(task.id, newStatus);
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case "low": return "text-green-400";
      case "medium": return "text-yellow-400";
      case "high": return "text-orange-400";
      case "urgent": return "text-red-400";
      default: return "text-gray-400";
    }
  };

  const getPriorityText = (priority: string) => {
    switch (priority) {
      case "low": return "Низкий";
      case "medium": return "Средний";
      case "high": return "Высокий";
      case "urgent": return "Срочный";
      default: return priority;
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "completed": return <CheckCircle2 className="h-4 w-4" />;
      case "in_progress": return <Clock className="h-4 w-4" />;
      default: return <Circle className="h-4 w-4" />;
    }
  };

  return (
    <>
      <Card className="holographic border-cyan-500/30 mb-3 hover:border-cyan-500/50 transition-colors" data-testid={`task-card-${task.id}`}>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className={`p-1 ${isUpdating ? 'animate-spin' : ''}`}>
                {getStatusIcon(task.status)}
              </div>
              <h3 className="font-semibold text-cyan-100 flex-1" data-testid="task-title">
                {task.title}
              </h3>
            </div>
            
            <div className="flex items-center space-x-2">
              <StatusQuickChange
                task={task}
                onStatusChange={(id, status) => handleStatusChange(status)}
                isUpdating={isUpdating}
              />
              
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={() => setIsEditOpen(true)}
                className="h-7 w-7 p-0 text-cyan-400 hover:text-cyan-300 hover:bg-cyan-500/20 transition-colors"
                data-testid={`edit-task-${task.id}`}
                title="Редактировать задачу"
              >
                <Edit className="h-4 w-4" />
              </Button>
              
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    className="h-7 w-7 p-0 text-cyan-300 hover:bg-cyan-500/20"
                    data-testid="task-menu-trigger"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="holographic border-cyan-500/50" data-testid="task-menu">
                  <DropdownMenuItem 
                    onClick={() => onDelete(task.id)}
                    className="text-red-400 hover:text-red-300 focus:text-red-300"
                    data-testid="delete-task"
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    Удалить
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-0">
          {task.description && (
            <p className="text-cyan-200 text-sm mb-3" data-testid="task-description">
              {task.description}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-4 text-xs text-cyan-400">
            <div className="flex items-center space-x-1">
              <span className="text-cyan-500">Приоритет:</span>
              <span className={`font-medium ${getPriorityColor(task.priority || 'medium')}`}>
                {getPriorityText(task.priority || 'medium')}
              </span>
            </div>
            
            {task.assignedToUser && (
              <div className="flex items-center space-x-1" data-testid="task-assignee">
                <UserIcon className="h-3 w-3" />
                <span>{task.assignedToUser.displayName}</span>
              </div>
            )}
            
            {task.dueDate && (
              <div className="flex items-center space-x-1" data-testid="task-due-date">
                <Calendar className="h-3 w-3" />
                <span>
                  {format(new Date(task.dueDate), "d MMM yyyy", { locale: ru })}
                </span>
              </div>
            )}

            {task.createdByUser && (
              <div className="flex items-center space-x-1 text-cyan-500" data-testid="task-creator">
                <span>Создал: {task.createdByUser.displayName}</span>
              </div>
            )}
          </div>

          {task.createdAt && (
            <div className="text-xs text-cyan-600 mt-2" data-testid="task-created-at">
              Создана: {format(new Date(task.createdAt), "d MMM yyyy в HH:mm", { locale: ru })}
            </div>
          )}
        </CardContent>
      </Card>

      <EditTaskForm
        task={task}
        users={users}
        currentUser={currentUser}
        onUpdateTask={onUpdateTask}
        isUpdating={isUpdating}
        open={isEditOpen}
        onOpenChange={setIsEditOpen}
      />
    </>
  );
}