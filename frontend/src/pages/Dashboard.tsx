// predixor/src/pages/Dashboard.tsx
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useGraphStore } from "../lib/store";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { Shield, Plus, Clock, ChevronRight } from "lucide-react";

export function Dashboard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    predicates,
    threats,
    controls,
    products,
    isLoadingLibrary,
    loadProductsList,
    createProduct,
    error,
  } = useGraphStore();

  const [isCreating, setIsCreating] = useState(false);
  const [isLoadingProducts, setIsLoadingProducts] = useState(false);

  // Load products list on mount
  useEffect(() => {
    setIsLoadingProducts(true);
    loadProductsList().finally(() => setIsLoadingProducts(false));
  }, [loadProductsList]);

  const handleNewProduct = async () => {
    setIsCreating(true);
    try {
      const productId = await createProduct(t("dashboard.newProductDefaultName"));
      navigate(`/product/${productId}`, { viewTransition: true });
    } catch (error) {
      console.error("Failed to create product:", error);
    } finally {
      setIsCreating(false);
    }
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return t("dashboard.justNow");
    if (diffMins < 60) return t("dashboard.minutesAgo", { count: diffMins });
    if (diffHours < 24) return t("dashboard.hoursAgo", { count: diffHours });
    if (diffDays < 7) return t("dashboard.daysAgo", { count: diffDays });
    return date.toLocaleDateString();
  };

  if (isLoadingLibrary) {
    return (
      <div className="h-screen flex items-center justify-center bg-navy-50">
        <div className="text-navy-500">{t("common.loading")}</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-navy-50">
      {/* Header */}
      <header className="bg-navy-900 flex-shrink-0">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-md bg-white flex items-center justify-center p-1">
              <img src="/logo.png" alt="" className="w-full h-full object-contain" />
            </div>
            <h1 className="text-lg font-semibold text-white">{t("dashboard.title")}</h1>
          </div>
          <div className="flex items-center gap-3">
            <LanguageSwitcher />
            <button
              onClick={() => navigate("/threat-library", { viewTransition: true })}
              className="flex items-center gap-2 px-3 py-1.5 bg-navy-800 text-navy-200 text-sm font-medium rounded-md hover:bg-navy-700 hover:text-white transition-colors"
            >
              {t("threatLibrary.title")}
            </button>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="max-w-6xl mx-auto px-6 py-8">
        {/* Error banner */}
        {error && (
          <div className="bg-crimson-50 border border-crimson-200 text-crimson-700 px-4 py-3 rounded-lg mb-6">
            {error}
          </div>
        )}

        {/* Products section */}
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-base font-semibold text-navy-900">{t("dashboard.productsTitle")}</h2>
            <p className="text-sm text-navy-500 mt-0.5">Manage threat modeling assessments</p>
          </div>
          <button
            onClick={handleNewProduct}
            disabled={isCreating}
            className="flex items-center gap-2 px-4 py-2 bg-crimson-600 text-white text-sm font-medium rounded-md hover:bg-crimson-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <Plus className="w-4 h-4" />
            {isCreating ? t("dashboard.creating") : t("dashboard.newProduct")}
          </button>
        </div>

        {/* Products grid */}
        {isLoadingProducts ? (
          <div className="text-center py-12 text-navy-500">
            <p>{t("dashboard.loadingProducts")}</p>
          </div>
        ) : products.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-lg border border-navy-200">
            <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-navy-50 flex items-center justify-center">
              <Shield className="w-6 h-6 text-navy-300" />
            </div>
            <p className="text-navy-600 font-medium">{t("dashboard.noProducts")}</p>
            <p className="text-sm text-navy-400 mt-1">{t("dashboard.getStarted")}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {products.map((product) => (
              <div
                key={product.id}
                onClick={() => navigate(`/product/${product.id}`, { viewTransition: true })}
                className="group bg-white rounded-lg border border-navy-200 p-4 cursor-pointer hover:border-crimson-200 hover:shadow-sm transition-all"
              >
                <div className="flex items-start justify-between">
                  <div className="min-w-0 flex-1">
                    <h3 className="font-medium text-navy-900 truncate">{product.name}</h3>
                    {product.version && (
                      <span className="text-xs text-navy-400 font-mono">v{product.version}</span>
                    )}
                  </div>
                  {product.assessor && (
                    <span className="text-xs bg-navy-50 text-navy-600 px-2 py-1 rounded flex-shrink-0 ml-2">
                      {product.assessor}
                    </span>
                  )}
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-navy-400">
                  <div className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {formatDate(product.created_at)}
                  </div>
                  <ChevronRight className="w-4 h-4 text-navy-300 group-hover:text-crimson-500 transition-colors" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Threat library stats */}
        <div className="mt-10 pt-6 border-t border-navy-200">
          <div className="flex items-center gap-3 mb-3">
            <Shield className="w-4 h-4 text-crimson-500" />
            <h3 className="text-sm font-semibold text-navy-900">{t("dashboard.threatLibrary")}</h3>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5 text-sm text-navy-600">
              <span className="font-medium">{predicates.length}</span>
              <span className="text-navy-400">{t("dashboard.predicates")}</span>
            </div>
            <span className="text-navy-300">·</span>
            <div className="flex items-center gap-1.5 text-sm text-navy-600">
              <span className="font-medium">{threats.length}</span>
              <span className="text-navy-400">{t("dashboard.threats")}</span>
            </div>
            <span className="text-navy-300">·</span>
            <div className="flex items-center gap-1.5 text-sm text-navy-600">
              <span className="font-medium">{controls.length}</span>
              <span className="text-navy-400">{t("dashboard.controls")}</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
