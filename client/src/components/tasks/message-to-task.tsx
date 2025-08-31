import { useState } from "react";
import { User, MessageWithUser } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CheckSquare } from "lucide-react";

interface MessageToTaskProps {
  message: MessageWithUser;
  users: User[];
  currentUser: User | null;
  chatType: string;
  onCreateTask: (taskData: any) => void;
  isCreating: boolean;
}

export default function MessageToTask({ 
  message, 
  users, 
  currentUser, 
  chatType, 
  onCreateTask, 
  isCreating 
}: MessageToTaskProps) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [priority, setPriority] = useState("medium");

  const handleCreateTask = () => {
    if (!currentUser || !title.trim()) return;

    const taskData = {
      title: title.trim(),
      description: `Создано из сообщения: "${message.content.substring(0, 100)}${message.content.length > 100 ? '...' : ''}"`,
      priority,
      assignedTo: (assignedTo && assignedTo !== "unassigned") ? assignedTo : undefined,
      createdBy: currentUser.id,
      chatType,
      relatedMessageId: message.id,
    };

    onCreateTask(taskData);
    setTitle("");
    setAssignedTo("");
    setPriority("medium");
    setOpen(false);
  };

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        className="text-cyan-400 hover:text-cyan-300 hover:bg-cyan-500/20 h-6 px-2"
        data-testid="message-to-task-button"
      >
        <CheckSquare className="h-3 w-3 mr-1" />
        Задача
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="holographic border-cyan-500/50 max-w-md" data-testid="message-to-task-dialog">
          <DialogHeader>
            <DialogTitle className="text-cyan-100">Создать задачу из сообщения</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="p-3 bg-black/30 rounded border border-cyan-500/30">
              <p className="text-xs text-cyan-400 mb-1">Сообщение от {message.user?.displayName}:</p>
              <p className="text-sm text-cyan-200 line-clamp-3">
                {message.content}
              </p>
            </div>

            <div className="space-y-2">
              <Label className="text-cyan-300">Название задачи</Label>
              <Input
                placeholder="Введите название задачи..."
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="bg-black/50 border-cyan-500/50 text-cyan-100"
                data-testid="task-title-from-message"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-cyan-300">Приоритет</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger 
                  className="bg-black/50 border-cyan-500/50 text-cyan-100"
                  data-testid="task-priority-from-message"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="holographic border-cyan-500/50">
                  <SelectItem value="low">Низкий</SelectItem>
                  <SelectItem value="medium">Средний</SelectItem>
                  <SelectItem value="high">Высокий</SelectItem>
                  <SelectItem value="urgent">Срочный</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-cyan-300">Исполнитель</Label>
              <Select value={assignedTo} onValueChange={setAssignedTo}>
                <SelectTrigger 
                  className="bg-black/50 border-cyan-500/50 text-cyan-100"
                  data-testid="task-assignee-from-message"
                >
                  <SelectValue placeholder="Выберите исполнителя..." />
                </SelectTrigger>
                <SelectContent className="holographic border-cyan-500/50">
                  <SelectItem value="unassigned">Не назначено</SelectItem>
                  {users.map((user) => (
                    <SelectItem key={user.id} value={user.id}>
                      {user.displayName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex justify-end space-x-2 pt-4">
              <Button 
                variant="outline" 
                onClick={() => setOpen(false)}
                className="border-cyan-500/50 text-cyan-300 hover:bg-cyan-500/20"
                data-testid="cancel-task-from-message"
              >
                Отмена
              </Button>
              <Button 
                onClick={handleCreateTask}
                disabled={isCreating || !title.trim()}
                className="bg-cyan-500 hover:bg-cyan-600 text-black"
                data-testid="create-task-from-message"
              >
                {isCreating ? "Создание..." : "Создать задачу"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}