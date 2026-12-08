import React from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { NavLink } from '@/components/NavLink';
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarFooter, useSidebar,
} from '@/components/ui/sidebar';
import { LayoutDashboard, Users, ClipboardList, User, LogOut, Dumbbell, Target, Clock, ScanLine, Bot, Apple, ChefHat, Bell, Briefcase, Home, UtensilsCrossed, Settings2, Film, Coins } from 'lucide-react';
import { CalendarDays } from 'lucide-react';
import { Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Video } from 'lucide-react';
import { usePendingSetVideos } from '@/hooks/usePendingSetVideos';

const adminItems = [
  { title: 'Dashboard', url: '/dashboard', icon: LayoutDashboard },
  { title: 'Alunos', url: '/alunos', icon: Users },
  { title: 'Alimentos', url: '/alimentos', icon: Apple },
  { title: 'Banco de refeições', url: '/banco-refeicoes', icon: ChefHat },
  { title: 'Exercícios', url: '/exercicios', icon: Settings2 },
  { title: 'Consultoria', url: '/consultoria', icon: Briefcase },
  { title: 'Vídeos', url: '/videos', icon: Video },
  { title: 'Agenda', url: '/agenda', icon: CalendarDays },
  { title: 'Financeiro', url: '/financeiro', icon: Wallet },
  { title: 'Custos de IA', url: '/custos-ia', icon: Coins },
  { title: 'Rede Social', url: '/rede-social', icon: Film },
];

const alunoItems = [
  { title: 'Home', url: '/minha-area', icon: Home },
  { title: 'Treinos', url: '/meus-treinos', icon: Dumbbell },
  { title: 'Dieta', url: '/minhas-dietas', icon: UtensilsCrossed },
  { title: 'Minhas Avaliações', url: '/minhas-avaliacoes', icon: ClipboardList },
  { title: 'Agenda', url: '/minha-agenda', icon: CalendarDays },
  { title: 'Perfil', url: '/perfil', icon: User },
];

const futureItems: any[] = [];

export function AppSidebar() {
  const { role, signOut, user, isAdmin } = useAuth();
  const { state } = useSidebar();
  const collapsed = state === 'collapsed';
  const location = useLocation();
  const navigate = useNavigate();
  const items = role === 'admin' ? adminItems : alunoItems;
  const pendingVideos = usePendingSetVideos(role === 'admin');

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  return (
    <Sidebar collapsible="icon" className="border-r border-border">
      <SidebarContent>
        <SidebarGroup>
          <div className="flex items-center gap-2 px-3 py-4">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg gradient-primary shrink-0">
              <Dumbbell className="h-4 w-4 text-primary-foreground" />
            </div>
            {!collapsed && <span className="text-lg font-bold text-foreground">MAROMBIEW</span>}
          </div>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Menu</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild>
                    <NavLink
                      to={item.url}
                      end
                      className="hover:bg-secondary"
                      activeClassName="bg-primary/10 text-primary font-medium"
                    >
                      <item.icon className="mr-2 h-4 w-4" />
                      {!collapsed && <span>{item.title}</span>}
                      {item.url === '/videos' && pendingVideos > 0 && (
                        <span className="ml-auto rounded-full bg-primary px-1.5 text-[10px] font-bold leading-5 text-primary-foreground tabular-nums" aria-label={`${pendingVideos} vídeos pendentes`} data-testid="videos-pending-badge">{pendingVideos}</span>
                      )}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Em Breve</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {futureItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton disabled className="opacity-40 cursor-not-allowed">
                    <item.icon className="mr-2 h-4 w-4" />
                    {!collapsed && <span>{item.title}</span>}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {isAdmin && (
        <SidebarFooter className="p-3">
          {!collapsed && (
            <div className="mb-2 text-xs text-muted-foreground truncate px-2">
              {user?.email}
            </div>
          )}
          <Button
            variant="ghost"
            size={collapsed ? 'icon' : 'default'}
            onClick={handleSignOut}
            className="w-full justify-start text-muted-foreground hover:text-destructive"
          >
            <LogOut className="h-4 w-4" />
            {!collapsed && <span className="ml-2">Sair</span>}
          </Button>
        </SidebarFooter>
      )}
    </Sidebar>
  );
}
