'use client';

import Sidebar from '@/components/Sidebar';
import Topbar from '@/components/Topbar';
import ResqverseWorkspace from '@/components/resqverse/ResqverseWorkspace';
import { useSidebar } from '@/lib/useSidebar';

export default function ResqversePage() {
  const {
    collapsed: sidebarCollapsed,
    toggle: toggleSidebar,
    mobileOpen,
    openMobile,
    closeMobile,
  } = useSidebar();

  return (
    <div className="min-h-screen bg-[#06111a] text-slate-100">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggle={toggleSidebar}
        mobileOpen={mobileOpen}
        onMobileClose={closeMobile}
      />
      <div className={`min-h-screen transition-[margin] duration-300 ${sidebarCollapsed ? 'md:ml-[68px]' : 'md:ml-[272px]'}`}>
        <Topbar onMobileMenuOpen={openMobile} />
        <main className="mx-auto w-full max-w-[1900px] p-3 sm:p-4 lg:p-5">
          <ResqverseWorkspace />
        </main>
      </div>
    </div>
  );
}
