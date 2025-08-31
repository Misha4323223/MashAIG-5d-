import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { User, InsertTask } from "@shared/schema";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarIcon, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";

const createTaskSchema = z.object({
  title: z.string().min(1, "Название задачи обязательно"),
  description: z.string().optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  assignedTo: z.string().optional(),
  dueDate: z.date().optional(),
});

type CreateTaskFormValues = z.infer<typeof createTaskSchema>;

interface CreateTaskFormProps {
  users: User[];
  currentUser: User | null;
  chatType: string;
  onCreateTask: (taskData: InsertTask) => void;
  isCreating: boolean;
}

export default function CreateTaskForm({ 
  users, 
  currentUser, 
  chatType, 
  onCreateTask, 
  isCreating 
}: CreateTaskFormProps) {
  const [open, setOpen] = useState(false);

  const form = useForm<CreateTaskFormValues>({
    resolver: zodResolver(createTaskSchema),
    defaultValues: {
      title: "",
      description: "",
      priority: "medium",
      assignedTo: "",
    },
  });

  const onSubmit = (data: CreateTaskFormValues) => {
    if (!currentUser) return;

    const taskData: InsertTask = {
      title: data.title,
      description: data.description || undefined,
      priority: data.priority || "medium",
      assignedTo: (data.assignedTo && data.assignedTo !== "unassigned") ? data.assignedTo : undefined,
      createdBy: currentUser.id,
      dueDate: data.dueDate ? data.dueDate.toISOString() : undefined,
      chatType,
    };

    onCreateTask(taskData);
    form.reset();
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button 
          className="w-full bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border-cyan-500/50 neon-glow"
          data-testid="create-task-button"
        >
          <Plus className="h-4 w-4 mr-2" />
          Новая задача
        </Button>
      </DialogTrigger>
      
      <DialogContent className="holographic border-cyan-500/50 max-w-md" data-testid="create-task-dialog">
        <DialogHeader>
          <DialogTitle className="text-cyan-100">Создать новую задачу</DialogTitle>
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
                      placeholder="Введите название задачи..."
                      {...field}
                      className="bg-black/50 border-cyan-500/50 text-cyan-100"
                      data-testid="task-title-input"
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
                  <FormLabel className="text-cyan-300">Описание (необязательно)</FormLabel>
                  <FormControl>
                    <Textarea 
                      placeholder="Описание задачи..."
                      {...field}
                      className="bg-black/50 border-cyan-500/50 text-cyan-100 resize-none"
                      rows={3}
                      data-testid="task-description-input"
                    />
                  </FormControl>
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
                        data-testid="task-priority-select"
                      >
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent className="holographic border-cyan-500/50">
                      <SelectItem value="low">Низкий</SelectItem>
                      <SelectItem value="medium">Средний</SelectItem>
                      <SelectItem value="high">Высокий</SelectItem>
                      <SelectItem value="urgent">Срочный</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="assignedTo"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-cyan-300">Исполнитель (необязательно)</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger 
                        className="bg-black/50 border-cyan-500/50 text-cyan-100"
                        data-testid="task-assignee-select"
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
                  <FormLabel className="text-cyan-300">Дедлайн (необязательно)</FormLabel>
                  <Popover>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          className={cn(
                            "w-full pl-3 text-left font-normal bg-black/50 border-cyan-500/50",
                            !field.value && "text-muted-foreground"
                          )}
                          data-testid="task-due-date-picker"
                        >
                          {field.value ? (
                            format(field.value, "dd.MM.yyyy")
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
                        disabled={(date) =>
                          date < new Date(new Date().setHours(0, 0, 0, 0))
                        }
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                  <FormDescription className="text-cyan-500 text-xs">
                    Выберите срок выполнения задачи
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex justify-end space-x-2">
              <Button 
                type="button" 
                variant="outline" 
                onClick={() => setOpen(false)}
                className="border-cyan-500/50 text-cyan-300 hover:bg-cyan-500/20"
                data-testid="cancel-task-button"
              >
                Отмена
              </Button>
              <Button 
                type="submit" 
                disabled={isCreating}
                className="bg-cyan-500 hover:bg-cyan-600 text-black"
                data-testid="save-task-button"
              >
                {isCreating ? "Создание..." : "Создать задачу"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}