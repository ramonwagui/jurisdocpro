import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  LayoutDashboard,
  FileText,
  Archive,
  Users,
  UserCircle,
  LogOut,
  Menu,
  X,
  Settings
} from 'lucide-react';
import { useState } from 'react';
import './Layout.css';

export function Layout() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  function handleSignOut() {
    signOut();
    navigate('/login');
  }

  const navItems = [
    { to: '/', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/processes', icon: FileText, label: 'Processos' },
    { to: '/archive', icon: Archive, label: 'Acervo' },
    { to: '/clients', icon: Users, label: 'Clientes' },
  ];

  if (user?.cargo === 'ADMIN') {
    navItems.push({ to: '/users', icon: UserCircle, label: 'Usuários' });
    navItems.push({ to: '/admin/settings', icon: Settings, label: 'Painel Admin' });
  }

  const pageMeta: Record<string, { title: string; subtitle: string }> = {
    '/': { title: 'Painel Geral', subtitle: 'Visão rápida dos processos e operações do escritório' },
    '/processes': { title: 'Processos', subtitle: 'Busca, acompanhamento e gestão processual' },
    '/processes/new': { title: 'Novo Processo', subtitle: 'Cadastro estruturado de processo judicial' },
    '/archive': { title: 'Acervo', subtitle: 'Documentos, indexação e consultas inteligentes' },
    '/clients': { title: 'Clientes', subtitle: 'Cadastro e relacionamento dos representados' },
    '/clients/new': { title: 'Novo Cliente', subtitle: 'Inclusão de dados cadastrais e contato' },
    '/users': { title: 'Usuários', subtitle: 'Gestão de acessos, cargos e permissões' },
    '/users/new': { title: 'Novo Usuário', subtitle: 'Criação de conta e atribuição de perfil' },
    '/admin/settings': { title: 'Configurações', subtitle: 'Parâmetros administrativos do sistema' },
  };

  const dynamicMeta = location.pathname.startsWith('/processes/')
    ? {
        title: location.pathname.endsWith('/edit') ? 'Editar Processo' : 'Processo',
        subtitle: 'Detalhes, prazos, audiências e documentação processual',
      }
    : location.pathname.startsWith('/clients/')
      ? { title: 'Cliente', subtitle: 'Dados cadastrais, processos vinculados e documentação' }
    : location.pathname.startsWith('/users/') && location.pathname.endsWith('/edit')
      ? { title: 'Editar Usuário', subtitle: 'Atualização de perfil e permissões de acesso' }
      : pageMeta[location.pathname] || {
          title: 'JurisDocPro',
          subtitle: 'Gestão jurídica com foco em produtividade e controle',
        };

  return (
    <div className="layout">
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <img
            className="sidebar-logo"
            src="/LOGO-JURISDOCPRO.png"
            alt="JurisDocPro"
          />
          <p className="sidebar-tagline">Inteligência operacional para escritórios jurídicos</p>
          <button className="close-btn" onClick={() => setSidebarOpen(false)}>
            <X size={20} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              onClick={() => setSidebarOpen(false)}
            >
              <item.icon size={20} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="user-info">
            <UserCircle size={20} />
            <div>
              <span className="user-name">{user?.nome}</span>
              <span className="user-role">{user?.cargo}</span>
            </div>
          </div>
          <button className="logout-btn" onClick={handleSignOut}>
            <LogOut size={18} />
            <span>Sair</span>
          </button>
        </div>
      </aside>

      <div className="overlay" onClick={() => setSidebarOpen(false)} />

      <main className="main-content">
        <header className="top-bar">
          <button className="menu-btn" onClick={() => setSidebarOpen(true)}>
            <Menu size={24} />
          </button>
          <div className="top-bar-brand">
            <img
              className="top-bar-logo"
              src="/LOGO-JURISDOCPRO.png"
              alt="JurisDocPro"
            />
          </div>
        </header>

        <section className="context-bar" aria-label="contexto da página">
          <div>
            <h1>{dynamicMeta.title}</h1>
            <p>{dynamicMeta.subtitle}</p>
          </div>
          <span className="context-role">{user?.cargo}</span>
        </section>

        <div className="page-content">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
