import {
  createContext,
  useContext,
  useState,
  useCallback,
  type ReactNode,
} from "react";

interface SidebarContextType {
  isExpanded: boolean;
  sidebarWidth: number;
  toggleSidebar: () => void;
  setIsExpanded: (value: boolean) => void;
  /// Màn hẹp (< 1024px): menu là ngăn kéo trượt ra, đóng/mở bằng nút ☰ trên thanh đầu trang.
  isMobileOpen: boolean;
  setMobileOpen: (value: boolean) => void;
}

const SidebarContext = createContext<SidebarContextType | undefined>(undefined);

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [isMobileOpen, setMobileOpen] = useState(false);
  const sidebarWidth = isExpanded ? 260 : 72;

  const toggleSidebar = useCallback(() => {
    setIsExpanded((prev) => !prev);
  }, []);

  return (
    <SidebarContext.Provider
      value={{
        isExpanded,
        sidebarWidth,
        toggleSidebar,
        setIsExpanded,
        isMobileOpen,
        setMobileOpen,
      }}
    >
      {children}
    </SidebarContext.Provider>
  );
}

export function useSidebar() {
  const context = useContext(SidebarContext);
  if (context === undefined) {
    // Return no-op fallback when used outside SidebarProvider
    return {
      isExpanded: false,
      sidebarWidth: 0,
      toggleSidebar: () => {},
      setIsExpanded: () => {},
      isMobileOpen: false,
      setMobileOpen: () => {},
    };
  }
  return context;
}
