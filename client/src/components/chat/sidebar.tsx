import { useState } from "react";
import { User } from "@shared/schema";
import { Brain, Cpu, Users, CheckSquare, X } from "lucide-react";
import TeamMember from "./team-member";
import TaskPanel from "../tasks/task-panel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import ConstructionToolsPanel from "@/components/construction-tools-panel";
import newLogo from "@assets/BOOOMERANGS LOGO_1755704043468.png";

interface SidebarProps {
  users: User[];
  currentUser: User | null;
  onlineCount: number;
  isAiActive: boolean;
  onAiToggle: () => void;
  currentChatType: "general" | "private" | "design";
  onClose?: () => void;
}

export default function Sidebar({ users, currentUser, onlineCount, isAiActive, onAiToggle, currentChatType, onClose }: SidebarProps) {

  return (
    <>
      {/* Header */}
      <div className="p-4 lg:p-6 border-b border-cyan-500/30 relative">
        {/* Mobile Close Button */}
        {onClose && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="absolute top-2 right-2 lg:hidden text-cyan-400 hover:text-cyan-300 hover:bg-cyan-900/20 p-2"
            data-testid="button-close-sidebar"
          >
            <X className="h-5 w-5" />
          </Button>
        )}
        
        <div className="flex flex-col items-center -mt-8 lg:-mt-12">
          <img 
            src={newLogo} 
            alt="BOOOMERANGS Logo" 
            className="w-32 lg:w-48 h-auto"
          />
          <div className="text-center -mt-4 lg:-mt-8">
            <h1 className="text-base lg:text-lg font-semibold neon-text" data-testid="text-app-title">
              BMGBRAND Chat
            </h1>
          </div>
        </div>
      </div>

      {/* AI Assistant Card */}
      {currentChatType === "general" && (
        <div className="p-4 border-b border-cyan-500/30">
          <div className="holographic rounded-xl p-3 neon-glow">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <button 
                  onClick={onAiToggle}
                  className="w-8 h-8 bg-cyan-500/20 rounded-full flex items-center justify-center neon-glow hover:bg-cyan-500/30 transition-colors cursor-pointer"
                >
                  <Cpu className="text-sm text-cyan-300" />
                </button>
                <span className="font-medium text-cyan-300" data-testid="text-ai-name">
                  BMG AI
                </span>
              </div>
              <div className="flex items-center space-x-2">
                <div className={`w-2 h-2 rounded-full ${isAiActive ? 'bg-cyan-400 animate-pulse' : 'bg-gray-500'}`}></div>
                <span className="text-xs text-cyan-400" data-testid="text-ai-status">
                  {isAiActive ? 'Активен' : 'Не активен'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Private AI Chat Info */}
      {currentChatType === "private" && (
        <div className="p-4 border-b border-cyan-500/30">
          <div className="holographic rounded-xl p-3 neon-glow">
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 bg-cyan-500/20 rounded-full flex items-center justify-center neon-glow">
                <Cpu className="text-sm text-cyan-300" />
              </div>
              <div className="flex-1">
                <span className="font-medium text-cyan-300 block" data-testid="text-ai-name">
                  BMG AI - Приватный режим
                </span>
                <div className="flex items-center space-x-2 mt-1">
                  <div className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></div>
                  <span className="text-xs text-cyan-400">Всегда активен</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Team and Tasks Tabs */}
      {currentChatType === "general" && (
        <div className="flex-1 overflow-y-auto">
          <Tabs defaultValue="team" className="h-full flex flex-col">
            <div className="px-4 pt-4">
              <TabsList className="grid w-full grid-cols-2 bg-black/50 border border-cyan-500/30">
                <TabsTrigger value="team" className="flex items-center space-x-2" data-testid="tab-team">
                  <Users className="h-4 w-4" />
                  <span>Команда</span>
                </TabsTrigger>
                <TabsTrigger value="tasks" className="flex items-center space-x-2" data-testid="tab-tasks">
                  <CheckSquare className="h-4 w-4" />
                  <span>Задачи</span>
                </TabsTrigger>
              </TabsList>
            </div>
            
            <TabsContent value="team" className="flex-1 overflow-y-auto mt-0">
              <div className="p-4">
                {users.length > 0 && (
                  <>
                    <h3 className="text-sm font-medium text-cyan-400 uppercase tracking-wide mb-3" data-testid="text-team-header">
                      {users.length === 1 ? 'Активный сотрудник' : 'Активные сотрудники'} ({users.length})
                    </h3>
                    
                    <div className="space-y-2">
                      {users.map((user) => (
                        <TeamMember
                          key={user.id}
                          user={user}
                          isCurrentUser={currentUser?.id === user.id}
                        />
                      ))}
                    </div>
                  </>
                )}
                
                {users.length === 0 && (
                  <div className="text-center py-8">
                    <p className="text-sm text-gray-500" data-testid="text-no-users">
                      Пока нет других участников
                    </p>
                  </div>
                )}
              </div>
            </TabsContent>
            
            <TabsContent value="tasks" className="flex-1 overflow-y-auto mt-0">
              <div className="p-4">
                <TaskPanel 
                  users={users}
                  currentUser={currentUser}
                  chatType={currentChatType}
                />
              </div>
            </TabsContent>
          </Tabs>
        </div>
      )}

      {/* Design Chat Info */}
      {currentChatType === "design" && (
        <div className="p-4 border-b border-purple-500/30">
          <div className="holographic rounded-xl p-3 neon-glow bg-purple-500/10">
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 bg-purple-500/20 rounded-full flex items-center justify-center neon-glow">
                <Brain className="text-sm text-purple-300" />
              </div>
              <div className="flex-1">
                <span className="font-medium text-purple-300 block" data-testid="text-ai-name">
                  BOOOM AI - Дизайнер-эксперт
                </span>
                <div className="flex items-center space-x-2 mt-1">
                  <div className="w-2 h-2 rounded-full bg-purple-400 animate-pulse"></div>
                  <span className="text-xs text-purple-400">Специалист по лекалам и концептам</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Design Workshop Tools */}
      {currentChatType === "design" && (
        <div className="flex-1 overflow-y-auto">
          <div className="p-4">
            <ConstructionToolsPanel />
          </div>
        </div>
      )}

      {/* Private Chat Info */}
      {currentChatType === "private" && (
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="text-center">
            <div className="w-16 h-16 bg-cyan-500/20 rounded-full flex items-center justify-center neon-glow mx-auto mb-4">
              <Cpu className="text-2xl text-cyan-300" />
            </div>
            <h3 className="text-lg font-medium text-cyan-300 mb-2">
              Приватный чат с AI
            </h3>
            <p className="text-sm text-cyan-400/70 max-w-xs">
              Общение происходит только между вами и BMG AI. 
              Ваши сообщения не видны другим пользователям.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
