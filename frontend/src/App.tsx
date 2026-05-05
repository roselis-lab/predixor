// predixor/src/App.tsx

import { Routes, Route } from "react-router-dom";
import { useEffect } from "react";
import { GraphProvider, useGraphStore } from "./lib/store";
import { Dashboard } from "./pages/Dashboard";
import { ProductEditor } from "./pages/ProductEditor";
import { ThreatLibraryPage } from "./pages/ThreatLibraryPage";

function AppContent() {
  const {
    loadThreatLibrary,
    isLoadingLibrary,
    error,
  } = useGraphStore();

  // Load threat library on mount
  useEffect(() => {
    loadThreatLibrary();
  }, [loadThreatLibrary]);

  if (error) {
    return (
      <div className="h-screen flex items-center justify-center">
        <div className="text-red-500">Error: {error}</div>
      </div>
    );
  }

  if (isLoadingLibrary) {
    return (
      <div className="h-screen flex items-center justify-center">
        <div className="text-muted-foreground">Loading threat library...</div>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<Dashboard />} />
      <Route path="/threat-library" element={<ThreatLibraryPage />} />
      <Route path="/product/:productId" element={<ProductEditor />} />
    </Routes>
  );
}

export default function App() {
  return (
    <GraphProvider>
      <AppContent />
    </GraphProvider>
  );
}
