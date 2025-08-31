import { Task } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger 
} from "@/components/ui/dropdown-menu";
import { ChevronDown, Clock, Play, Eye, CheckCircle, X } from "lucide-react";

interface StatusQuickChangeProps {
  task: Task;
  onStatusChange: (id: string, status: "pending" | "in_progress" | "on_review" | "completed" | "cancelled") => void;
  isUpdating: boolean;
}

export default function StatusQuickChange({ task, onStatusChange, isUpdating }: StatusQuickChangeProps) {
  const statusConfig = {
    pending: { 
      label: "Ожидает", 
      color: "text-gray-400", 
      bgColor: "bg-gray-400/20",
      icon: Clock 
    },
    in_progress: { 
      label: "В работе", 
      color: "text-blue-400", 
      bgColor: "bg-blue-400/20",
      icon: Play 
    },
    on_review: { 
      label: "На проверке", 
      color: "text-yellow-400", 
      bgColor: "bg-yellow-400/20",
      icon: Eye 
    },
    completed: { 
      label: "Завершена", 
      color: "text-green-400", 
      bgColor: "bg-green-400/20",
      icon: CheckCircle 
    },
    cancelled: { 
      label: "Отменена", 
      color: "text-red-400", 
      bgColor: "bg-red-400/20",
      icon: X 
    }
  };

  const currentStatus = statusConfig[task.status as keyof typeof statusConfig];
  const CurrentIcon = currentStatus.icon;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          disabled={isUpdating}
          className={`h-6 px-2 text-xs ${currentStatus.color} ${currentStatus.bgColor} hover:opacity-80 transition-all`}
          data-testid={`status-dropdown-${task.id}`}
        >
          <CurrentIcon className="h-3 w-3 mr-1" />
          {currentStatus.label}
          <ChevronDown className="h-3 w-3 ml-1" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="holographic border-cyan-500/50" data-testid={`status-menu-${task.id}`}>
        {Object.entries(statusConfig).map(([status, config]) => {
          const Icon = config.icon;
          return (
            <DropdownMenuItem
              key={status}
              onClick={() => onStatusChange(task.id, status as any)}
              disabled={task.status === status}
              className={`flex items-center space-x-2 ${config.color} hover:${config.bgColor} focus:${config.bgColor} ${task.status === status ? 'opacity-50' : ''}`}
              data-testid={`status-option-${status}-${task.id}`}
            >
              <Icon className="h-4 w-4" />
              <span>{config.label}</span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}