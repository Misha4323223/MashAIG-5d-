import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { User, Task, InsertTask } from "@shared/schema";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { ru } from "date-fns/locale";

const editTaskSchema = z.object({
  title: z.string().min(1, "Название задачи обязательно"),
  description: z.string().optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  assignedTo: z.string().optional(),
  status: z.enum(["pending", "in_progress", "on_review", "completed", "cancelled"]),
  dueDate: z.date().optional(),
});

type EditTaskFormValues = z.infer<typeof editTaskSchema>;

interface EditTaskFormProps {
  task: Task;
  users: User[];
  currentUser: User | null;
  onUpdateTask: (id: string, updates: Partial<InsertTask>) => void;
  isUpdating: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function EditTaskForm({ 
  task,
  users, 
  currentUser, 
  onUpdateTask, 
  isUpdating,
  open,
  onOpenChange
}: EditTaskFormProps) {
  const form = useForm<EditTaskFormValues>({
    resolver: zodResolver(editTaskSchema),
    defaultValues: {
      title: task.title,
      description: task.description || "",
      priority: (task.priority as "low" | "medium" | "high" | "urgent") || "medium",
      assignedTo: task.assignedTo || "unassigned",
      status: task.status as "pending" | "in_progress" | "on_review" | "completed" | "cancelled",
      dueDate: task.dueDate ? new Date(task.dueDate) : undefined,
    },
  });

  const onSubmit = (data: EditTaskFormValues) => {
    const updates: Partial<InsertTask> = {
      title: data.title,
      description: data.description || undefined,
      priority: data.priority || "medium",
      assignedTo: (data.assignedTo && data.assignedTo !== "unassigned") ? data.assignedTo : undefined,
      status: data.status,
      dueDate: data.dueDate ? data.dueDate.toISOString() : undefined,
    };

    onUpdateTask(task.id, updates);
    onOpenChange(false);
  };

  const statusLabels = {
    pending: "Ожидает",
    in_progress: "В работе", 
    on_review: "На проверке",
    completed: "Завершена",
    cancelled: "Отменена"
  };

  const priorityLabels = {
    low: "Низкий",
    medium: "Средний", 
    high: "Высокий",
    urgent: "Срочный"
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="holographic border-cyan-500/50 max-w-md" data-testid="edit-task-dialog">
        <DialogHeader>
          <DialogTitle className="text-cyan-100">Редактировать задачу</DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-cyan-300">Название задачи</FormLabel>
                  <FormControl>
                    <Input 
                      placeholder="Название задачи"
                      {...field}
                      className="bg-black/50 border-cyan-500/50 text-cyan-100"
                      data-testid="edit-task-title-input"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-cyan-300">Описание</FormLabel>
                  <FormControl>
                    <Textarea 
                      placeholder="Описание задачи..."
                      {...field}
                      className="bg-black/50 border-cyan-500/50 text-cyan-100 resize-none"
                      rows={3}
                      data-testid="edit-task-description-input"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="status"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-cyan-300">Статус</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger 
                          className="bg-black/50 border-cyan-500/50 text-cyan-100"
                          data-testid="edit-task-status-select"
                        >
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent className="holographic border-cyan-500/50">
                        {Object.entries(statusLabels).map(([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="priority"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-cyan-300">Приоритет</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger 
                          className="bg-black/50 border-cyan-500/50 text-cyan-100"
                          data-testid="edit-task-priority-select"
                        >
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent className="holographic border-cyan-500/50">
                        {Object.entries(priorityLabels).map(([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="assignedTo"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-cyan-300">Исполнитель</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger 
                        className="bg-black/50 border-cyan-500/50 text-cyan-100"
                        data-testid="edit-task-assignee-select"
                      >
                        <SelectValue placeholder="Выберите исполнителя..." />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent className="holographic border-cyan-500/50">
                      <SelectItem value="unassigned">Не назначено</SelectItem>
                      {users.map((user) => (
                        <SelectItem key={user.id} value={user.id}>
                          {user.displayName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="dueDate"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel className="text-cyan-300">Дедлайн</FormLabel>
                  <Popover>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          className={cn(
                            "w-full pl-3 text-left font-normal bg-black/50 border-cyan-500/50",
                            !field.value && "text-muted-foreground"
                          )}
                          data-testid="edit-task-due-date-picker"
                        >
                          {field.value ? (
                            format(field.value, "PPP", { locale: ru })
                          ) : (
                            <span>Выберите дату</span>
                          )}
                          <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0 holographic border-cyan-500/50" align="start">
                      <Calendar
                        mode="single"
                        selected={field.value}
                        onSelect={field.onChange}
                        disabled={(date) => date < new Date()}
                        initialFocus
                        className="bg-black/80"
                      />
                      {field.value && (
                        <div className="p-2 border-t border-cyan-500/30">
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            onClick={() => field.onChange(undefined)}
                            className="w-full text-cyan-400 hover:text-cyan-300"
                          >
                            Убрать дедлайн
                          </Button>
                        </div>
                      )}
                    </PopoverContent>
                  </Popover>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex justify-end space-x-2 pt-4">
              <Button 
                type="button"
                variant="outline" 
                onClick={() => onOpenChange(false)}
                className="border-cyan-500/50 text-cyan-300 hover:bg-cyan-500/20"
                data-testid="cancel-edit-task"
              >
                Отмена
              </Button>
              <Button 
                type="submit"
                disabled={isUpdating}
                className="bg-cyan-500 hover:bg-cyan-600 text-black"
                data-testid="save-edit-task"
              >
                {isUpdating ? "Сохранение..." : "Сохранить"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}