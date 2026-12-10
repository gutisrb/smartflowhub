"use client"

import { useState, useEffect, useCallback, useMemo, useRef } from "react"
import { createClient } from "@/lib/supabase/client"
import { adoptDemoSession } from "@/lib/supabase/demo-preview"
import { trackDemo } from "@/lib/demo-track"
import { LoginForm } from "@/components/auth/login-form"
import { Sidebar } from "@/components/dashboard/sidebar"
import { useUnifiedModules } from "@/lib/modules/hooks"
import { ModuleKey } from "@/lib/modules/types"
import { Button } from "@/components/ui/button"
import { LogOut, Sparkles, Menu, Activity, X as XIcon } from "lucide-react"
import { NotificationPanel } from "@/components/dashboard/notification-panel"
import { motion, AnimatePresence } from "framer-motion"
import { cn } from "@/lib/utils"
import { isGroupClient, GROUP_CLIENTS, BOOK_STORE_CLIENTS, getBookStoreConfig } from "@/lib/brand-configs"

// Import module components
import { GrowthEngineModule } from "@/components/modules/growth-engine-module"
import { EmailOutreachModule } from "@/components/modules/email-outreach-module"
import { SocialChatbotModule } from "@/components/modules/social-chatbot-module"
import { WebsiteChatbotModule } from "@/components/modules/website-chatbot-module"
import { AgentDatabaseModule } from "@/components/modules/agent-database-module"
import { AgentLeadsModule } from "@/components/modules/agent-leads-module"
import { ChatbotAnalyticsModule } from "@/components/modules/chatbot-analytics-module"
import { CalendarModule } from "@/components/modules/calendar-module"
import { SettingsModule } from "@/components/modules/settings-module"
import { inferNicheKey, NICHE_CONFIGS } from "@/lib/niche-config"
import { IntroStep } from "@/components/onboarding/steps/intro-step"
import { OnboardingTour } from "@/components/onboarding/onboarding-tour"
import { canChangeView, shouldSwallowKey } from "@/lib/onboarding/tour-lock"
import { setStatusLabels } from "@/lib/lead-status"
import { isServiceNiche, isQuoteNiche, tourHeroFor, tourFileFor, focusBeatsFor, focusFollowFor } from "@/lib/onboarding/tour-slots"
import { TourFocus } from "@/components/onboarding/tour-focus"
import { brandAccent } from "@/lib/brand-color"
import { PonudaModule } from "@/components/modules/ponuda-module"
import { CommandCenterModule } from "@/components/modules/command-center-module"
import type { OnboardingCopy } from "@/lib/onboarding/types"

export default function DashboardPage() {
  const [activeModule, setActiveModule] = useState<ModuleKey>('command-center')
  const [clientId, setClientId] = useState<string | null>(null)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [clientName, setClientName] = useState("")
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [demoNiche, setDemoNiche] = useState<string | null>(null)
  const [brandHex, setBrandHex] = useState<string | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  // For group clients: selected brand IDs (multi-select). Default = first brand only.
  const [selectedBrandIds, setSelectedBrandIds] = useState<string[]>([])
  // Intervencija notifications
  const [intervencijaToasts, setIntervencijaToasts] = useState<{ id: string; brandName: string; color: string }[]>([])
  const [onboardedAt, setOnboardedAt] = useState<string | null>(null)
  const [onboardingCopy, setOnboardingCopy] = useState<OnboardingCopy | null>(null)
  const [showOnboarding, setShowOnboarding] = useState(false)
  const [onboardingPhase, setOnboardingPhase] = useState<'intro' | 'tour'>('intro')
  const [inboxPlayback, setInboxPlayback] = useState(false)
  const [tourSlot, setTourSlot] = useState<string | null>(null)
  // Hero customer each beat spotlights — niche-branched (service demos seed
  // Marija/Dragana, product demos Stefan/Jelena), so highlights actually match.
  const tourIsService = isServiceNiche(demoNiche)
  // this business's own words for the stored statuses (Business Sheet); set before any module renders
  useMemo(() => {
    const sheet = (onboardingCopy as any)?.business_sheet
    setStatusLabels(sheet?.status_labels ?? null, sheet?.won_tile ?? null)
  }, [onboardingCopy])
  // The tenant's own accent, floored so it still reads on the dark UI.
  const accent = brandAccent(brandHex)
  const tourOwnHeroes = (onboardingCopy as any)?.tour_heroes ?? null // this demo's real hero names (seed_onboarding_story.mjs); the fixed names are the fallback
  const tourHeroName = showOnboarding ? tourHeroFor(tourSlot, tourIsService, tourOwnHeroes) : null
  const tourActive = showOnboarding && onboardingPhase === 'tour'

  // Every navigation the viewer starts goes through here. While the tour runs only the tour
  // moves the page (it calls setActiveModule directly), so no click path can walk off the
  // beat, however it got past the pointer lock.
  const changeView = (view: ModuleKey) => {
    if (!canChangeView(tourActive, "user")) return
    userPickedRef.current = true
    setActiveModule(view)
    setSidebarOpen(false)
  }

  // The tour is a guided film, not a live session: while it runs, clicks anywhere but the
  // tour card are swallowed (the viewer was able to open modals under the highlight and
  // walk off to other pages mid-beat). Scrolling still works — the long pages are meant
  // to be read — and the cursor stops promising clickable things (globals.css).
  useEffect(() => {
    if (!tourActive) return
    const root = document.documentElement
    root.classList.add('tour-locked')
    const swallow = (e: Event) => {
      const t = e.target as Element | null
      if (t && typeof t.closest === 'function' && t.closest('[data-tour-ui]')) return
      e.preventDefault()
      e.stopPropagation()
    }
    // Escape closes Radix dialogs from a document-level listener, so it is stopped here, at the
    // window in the capture phase, before any of them see it. Everything else only needs its
    // default action cancelled, which leaves the tour card's own shortcuts working.
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as Element | null
      const inTourUi = !!(t && typeof t.closest === 'function' && t.closest('[data-tour-ui]'))
      if (!shouldSwallowKey(e.key, inTourUi)) return
      e.preventDefault()
      if (e.key === 'Escape') e.stopPropagation()
    }
    const types = ['pointerdown', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'submit']
    types.forEach(ty => window.addEventListener(ty, swallow, true))
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keyup', onKey, true)
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    return () => {
      root.classList.remove('tour-locked')
      types.forEach(ty => window.removeEventListener(ty, swallow, true))
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('keyup', onKey, true)
    }
  }, [tourActive])

  // Primary effective clientId — first selected brand (used by AI Agent, module loading, etc.)
  const effectiveClientId = useMemo(() => {
    if (clientId && isGroupClient(clientId)) {
      const ids = selectedBrandIds.length > 0 ? selectedBrandIds : GROUP_CLIENTS[clientId] ?? []
      return ids[0] ?? null
    }
    return clientId
  }, [clientId, selectedBrandIds])

  const supabase = createClient()
  const { modules: availableModules, loading: isLoading } = useUnifiedModules(effectiveClientId)

  const checkSession = useCallback(async () => {
    // A demo-preview tab arrives holding freshly minted tokens; install them
    // before anything asks who is signed in.
    await adoptDemoSession(supabase)
    const { data: { session } } = await supabase.auth.getSession()
    if (session) {
      setIsAuthenticated(true)
      setUserEmail(session.user.email || null)
      if (session.user.email) {
        const { data } = await supabase
          .from('clients')
          .select('id, name, demo_niche, demo_brand_color')
          .eq('email', session.user.email)
          .single()

        if (data) {
          setClientId(data.id)
          setClientName(data.name)
          setDemoNiche((data as any).demo_niche ?? null)
          setBrandHex((data as any).demo_brand_color ?? null)
          // Onboarding gating fields — guarded so a pre-migration schema
          // (columns absent) never breaks login; on error treat as onboarded.
          const { data: ob, error: obErr } = await supabase
            .from('clients')
            .select('onboarded_at, onboarding_copy')
            .eq('id', data.id)
            .maybeSingle()
          if (obErr) {
            setOnboardedAt(new Date().toISOString())
          } else {
            setOnboardedAt((ob as any)?.onboarded_at ?? null)
            setOnboardingCopy((ob as any)?.onboarding_copy ?? null)
          }
        }
      }
    }
  }, [supabase])

  useEffect(() => {
    checkSession()
  }, [checkSession])

  // A demo tenant's dashboard actually loaded in a browser (a mail scanner fetching the link does not get this far).
  useEffect(() => {
    if (isAuthenticated && demoNiche) void trackDemo({ kind: "view" })
  }, [isAuthenticated, demoNiche])

  // Landing module.
  //
  // The module list arrives in stages. During one of those frames `command-center`
  // is briefly absent, the old fallback picked availableModules[0] — Email Outreach,
  // the raw 500-row table — and that choice then stuck because it was itself valid.
  // Net effect: the operator opened the app every day on a list of 500 archived
  // leads instead of the seven that need a decision.
  //
  // So the landing choice is made ONCE, after the list settles, and only until the
  // operator picks something themselves.
  // "Settled" is not a state we can detect: isLoading goes false while the list is
  // still partial, which is how the fallback kept landing on Email Outreach. So we
  // keep steering to the conveyor for as long as the operator hasn't chosen a module
  // themselves — once they click anything, we never override again.
  const userPickedRef = useRef(false)
  useEffect(() => {
    if (isLoading || availableModules.length === 0) return

    if (!userPickedRef.current) {
      const cc = availableModules.find(m => m.key === 'command-center')
      if (cc && activeModule !== cc.key) { setActiveModule(cc.key); return }
    }
    if (!availableModules.some(m => m.key === activeModule)) {
      setActiveModule(availableModules[0].key)
    }
  }, [availableModules, isLoading, activeModule])

  // Show onboarding after modules are ready.
  // Demo tenants (a lead's personalized demo): replay on EVERY login — it's the sales pitch.
  // Real/agency accounts: show once (gated by onboarded_at + localStorage).
  useEffect(() => {
    if (isLoading || !clientId || availableModules.length === 0) return
    const isDemoTenant = !!demoNiche
    if (!isDemoTenant) {
      if (onboardedAt) return
      if (typeof window !== "undefined" && localStorage.getItem(`sf_onboarded_${clientId}`)) return
    }
    setOnboardingPhase('intro')
    setShowOnboarding(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, clientId, onboardedAt, availableModules.length, demoNiche])

  // ── Intervencija realtime notifications ──────────────────────────────────
  useEffect(() => {
    if (!clientId || !isAuthenticated) return
    const brandIds = isGroupClient(clientId)
      ? (selectedBrandIds.length > 0 ? selectedBrandIds : (GROUP_CLIENTS[clientId] ?? []))
      : [clientId]

    // Request browser notification permission once
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission()
    }

    const channels = brandIds.map(brandId => {
      const config = BOOK_STORE_CLIENTS[brandId]
      if (!config) return null
      return supabase
        .channel(`intervencija_${config.crmTable}_${brandId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: config.crmTable, filter: 'status=eq.Intervencija' },
          () => {
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              new Notification(`Intervencija — ${config.brandName}`, {
                body: 'Kupac čeka vaš odgovor. Otvorite AI Agent.',
                icon: '/favicon.ico',
              })
            }
            setIntervencijaToasts(prev => [
              { id: `${brandId}-${Date.now()}`, brandName: config.brandName, color: config.color ?? '#10b981' },
              ...prev.slice(0, 2),
            ])
          }
        )
        .subscribe()
    })

    return () => {
      channels.forEach(ch => { if (ch) supabase.removeChannel(ch) })
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, isAuthenticated, selectedBrandIds.join(',')])

  const handleLogout = async () => {
    await supabase.auth.signOut()
    setIsAuthenticated(false)
    setClientId(null)
    setUserEmail(null)
    setActiveModule('command-center')
  }

  const markOnboarded = useCallback(async () => {
    setShowOnboarding(false)
    setTourSlot(null)
    if (!clientId) return
    if (typeof window !== "undefined") localStorage.setItem(`sf_onboarded_${clientId}`, "1")
    await supabase.from('clients').update({ onboarded_at: new Date().toISOString() }).eq('id', clientId)
  }, [clientId, supabase])

  const replayOnboarding = useCallback(async () => {
    if (!clientId) return
    if (typeof window !== "undefined") localStorage.removeItem(`sf_onboarded_${clientId}`)
    setOnboardedAt(null)
    setOnboardingPhase('intro')
    setTourSlot(null)
    setInboxPlayback(false)
    setShowOnboarding(true)
    await supabase.from('clients').update({ onboarded_at: null }).eq('id', clientId)
  }, [clientId, supabase])

  const terminology = useMemo(() => {
    const isRecruitment =
      effectiveClientId === '7ac02189-d0ec-4532-baa6-d7d4dc84b87c' ||
      effectiveClientId === 'OZ Avala' ||
      clientName?.toLowerCase().includes('mjob')

    if (isRecruitment) {
      return {
        title: "Regrutacija",
        highlight: "Engine",
        entity: "Kandidat",
        entities: "Kandidati",
        group: "Pozicija",
        groups: "Pozicije",
        dbTitle: "Baza Regrutacije",
        dbItem: "Oglas",
        searchPlaceholder: "Pretraži kandidate, pozicije...",
        tableHeaders: ["Profil Kandidata", "Prijavljena Pozicija", "Faza Procesa", "Aktivnost"]
      }
    }

    return {
      title: "Growth",
      highlight: "Engine",
      entity: "Lead",
      entities: "Leads",
      group: "Company",
      groups: "Companies",
      dbTitle: "Agent Knowledge",
      dbItem: "Context Node",
      searchPlaceholder: "Search trajectories, names...",
      tableHeaders: ["Identity Profile", "Comms Node", "Vector Status", "Activity"]
    }
  }, [effectiveClientId, clientName])

  const isBookStoreClient = getBookStoreConfig(effectiveClientId) !== null

  // Filter modules for recruitment demo
  const filteredModules = useMemo(() => {
    const isRecruitment = clientName?.toLowerCase().includes('mjob')
    if (isRecruitment) {
      return availableModules.filter(m =>
        ['business-crm', 'agent-database', 'agent-leads', 'social-chatbot', 'chatbot-analytics'].includes(m.key)
      )
    }
    return availableModules
  }, [availableModules, clientName])

  // Get settings for the active module from DB (no config file needed)
  const getActiveModuleSettings = () => {
    const mod = availableModules.find(m => m.key === activeModule)
    return mod?.settings || {}
  }

  const renderModule = () => {
    if (!effectiveClientId) return (
      <div className="flex flex-col items-center justify-center p-20 glass-card rounded-3xl animate-in zoom-in duration-700">
        <Sparkles className="w-12 h-12 text-emerald mb-4 animate-pulse" />
        <h2 className="text-xl font-outfit text-silver uppercase tracking-widest">Učitavanje sistema</h2>
        <p className="text-muted-foreground mt-2">Povezivanje sa Vašim podacima...</p>
      </div>
    )

    const settings = getActiveModuleSettings()

    switch (activeModule) {
      case 'command-center':
        return <CommandCenterModule clientId={effectiveClientId} />
      case 'growth-engine':
        return <GrowthEngineModule
          clientId={effectiveClientId}
          tableName="kontakti"
          statuses={settings.statuses || ['Novi Lead', 'enriched', 'Kontaktiran', 'Meeting Booked', 'Closed', 'Lost', 'Sent']}
        />
      case 'business-crm':
        if (demoNiche) return <AgentLeadsModule clientId={effectiveClientId} demoMode nicheKey={inferNicheKey(demoNiche)} tourHighlightName={(tourSlot === 'crm' || tourSlot === 'crm-izgubljen') ? tourHeroName ?? undefined : undefined} orderTracking={!!(onboardingCopy as any)?.business_sheet?.flows?.orderTracking} tourOpenLogName={showOnboarding ? tourFileFor(tourSlot, tourIsService, tourOwnHeroes) ?? undefined : undefined} />
        return <GrowthEngineModule
          clientId={effectiveClientId}
          tableName="kontakti"
          statuses={settings.statuses || ['Novi Lead', 'enriched', 'Kontaktiran', 'Meeting Booked', 'Closed', 'Lost', 'Sent']}
        />
      case 'calendar':
        return <CalendarModule clientId={effectiveClientId} nicheKey={inferNicheKey(demoNiche)} demoMode={!!demoNiche} tourHighlightName={tourSlot === 'termini' ? tourHeroName ?? undefined : undefined} />
      case 'email-outreach':
        return <EmailOutreachModule
          clientId={effectiveClientId}
          tableName="kontakti"
        />
      case 'agent-database': {
        const nicheKey = inferNicheKey(demoNiche)
        const nicheCatalogLabel = demoNiche ? (NICHE_CONFIGS[nicheKey]?.catalogLabel ?? 'Usluge') : 'Usluge'
        return <AgentDatabaseModule
          clientId={effectiveClientId}
          catalogSource={(onboardingCopy as any)?.catalog_source ?? null}
          catalogSyncedAt={(onboardingCopy as any)?.catalog_synced_at ?? null}
          catalogTerms={(onboardingCopy as any)?.offer_terms ?? null}
          serviceMode={isServiceNiche(demoNiche)}
          quoteMode={isQuoteNiche(demoNiche)}
          terminology={terminology}
          selectedBrandIds={isBookStoreClient && selectedBrandIds.length > 1 ? selectedBrandIds : undefined}
          demoMode={!!demoNiche && !isBookStoreClient}
          demoLabel={nicheCatalogLabel}
          nicheKey={nicheKey}
        />
      }
      case 'agent-leads':
        return <AgentLeadsModule clientId={effectiveClientId} terminology={terminology} selectedBrandIds={isBookStoreClient && selectedBrandIds.length > 1 ? selectedBrandIds : undefined} />
      case 'social-chatbot':
        return <SocialChatbotModule clientId={effectiveClientId} selectedBrandIds={isBookStoreClient && selectedBrandIds.length > 0 ? selectedBrandIds : undefined} clientName={clientName} nicheKey={demoNiche ? inferNicheKey(demoNiche) : undefined} demoMode={!!demoNiche} demoPlayback={inboxPlayback} tourFocusName={(tourSlot === 'inbox' || tourSlot === 'inbox-intervencija' || tourSlot === 'inbox-odgovor') ? tourHeroName ?? undefined : undefined} tourPhonePanel={showOnboarding && (tourSlot === 'inbox' || tourSlot === 'inbox-intervencija' || tourSlot === 'inbox-odgovor') ? 'chat' : undefined} />
      case 'website-chatbot':
        return <WebsiteChatbotModule clientId={effectiveClientId} />
      case 'chatbot-analytics':
        return <ChatbotAnalyticsModule clientId={effectiveClientId} selectedBrandIds={isBookStoreClient && selectedBrandIds.length > 1 ? selectedBrandIds : undefined} demoNiche={demoNiche} />
      case 'ponuda':
        return <PonudaModule clientName={clientName} brandColor={accent} niche={demoNiche} flows={(onboardingCopy as any)?.business_sheet?.flows ?? null} onReplay={replayOnboarding} />
      case 'settings':
        return <SettingsModule clientId={effectiveClientId} selectedBrandIds={selectedBrandIds.length > 0 ? selectedBrandIds : undefined} />
      default:
        return <div className="p-8 text-center glass-card rounded-2xl">Modul trenutno nije dostupan</div>
    }
  }

  const getModuleLabel = () => {
    if (!activeModule) return "Command Center"
    const module = availableModules.find(m => m.key === activeModule)
    return module?.displayName || "Command Center"
  }

  if (!isAuthenticated) {
    return <LoginForm onLoginSuccess={checkSession} />
  }

  return (
    <div data-tour-lockable className="flex h-screen bg-background overflow-hidden font-sans">
      {/* Mobile overlay backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {isAuthenticated && (
        <Sidebar
          currentView={activeModule}
          onViewChange={(view) => changeView(view)}
          clientName={clientName}
          clientId={effectiveClientId}
          modules={filteredModules}
          loading={isLoading}
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          isGroup={clientId ? isGroupClient(clientId) : false}
          groupBrands={clientId && isGroupClient(clientId)
            ? (GROUP_CLIENTS[clientId] ?? []).map(id => ({ id, config: BOOK_STORE_CLIENTS[id] })).filter(b => b.config)
            : undefined}
          selectedBrandIds={selectedBrandIds.length > 0 ? selectedBrandIds : (clientId && isGroupClient(clientId) ? [GROUP_CLIENTS[clientId]?.[0] ?? ''] : undefined)}
          onBrandSelectionChange={(ids) => setSelectedBrandIds(ids)}
          logoUrl={(onboardingCopy as any)?.brand_logo ?? null}
          locked={tourActive}
        />
      )}

      <main className="flex-1 flex flex-col overflow-hidden relative z-10 min-w-0">
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Header */}
          <header className="h-14 md:h-16 flex items-center justify-between px-4 md:px-8 shrink-0 border-b border-white/[0.06] gap-3">
            <div className="flex items-center gap-3">
              {/* Hamburger — mobile only */}
              <button
                className="md:hidden p-2 rounded-xl bg-white/5 border border-white/10 text-zinc-400 hover:text-emerald hover:border-emerald/30 transition-all duration-200 shrink-0"
                onClick={() => setSidebarOpen(true)}
              >
                <Menu className="w-5 h-5" />
              </button>

              {/* Active brand indicator — mobile only, group clients */}
              {clientId && isGroupClient(clientId) && effectiveClientId && BOOK_STORE_CLIENTS[effectiveClientId] && (
                <button
                  onClick={() => setSidebarOpen(true)}
                  className="md:hidden flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border shrink-0 transition-all duration-200 active:scale-95"
                  style={{
                    backgroundColor: `${BOOK_STORE_CLIENTS[effectiveClientId].color}12`,
                    borderColor: `${BOOK_STORE_CLIENTS[effectiveClientId].color}30`,
                  }}
                >
                  <span className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: BOOK_STORE_CLIENTS[effectiveClientId].color, boxShadow: `0 0 6px ${BOOK_STORE_CLIENTS[effectiveClientId].color}80` }} />
                  <span className="text-[10px] font-semibold max-w-[76px] truncate"
                    style={{ color: BOOK_STORE_CLIENTS[effectiveClientId].color }}>
                    {selectedBrandIds.length > 1
                      ? `${selectedBrandIds.length} brenda`
                      : BOOK_STORE_CLIENTS[effectiveClientId].brandName}
                  </span>
                </button>
              )}

              <h1 className="text-base md:text-2xl font-outfit font-light text-silver tracking-tight truncate">
                {getModuleLabel()}
              </h1>
            </div>

            <div className="flex items-center gap-2 md:gap-6">

              <div className="flex items-center gap-2 md:gap-4">
                <NotificationPanel
                  clientId={effectiveClientId}
                  demoNiche={demoNiche}
                  onNavigate={(key) => setActiveModule(key as ModuleKey)}
                />

                <div className="h-8 w-px bg-white/10 hidden sm:block" />

                <div className="flex items-center gap-2 md:gap-4 group cursor-pointer">
                  <div className="hidden md:flex flex-col items-end">
                    <span className="text-sm font-medium text-silver group-hover:text-emerald transition-colors">{clientName}</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={handleLogout}
                    className="rounded-xl hover:bg-rose-500/10 hover:text-rose-400 border border-transparent hover:border-rose-500/20 transition-all duration-300 w-8 h-8 md:w-10 md:h-10"
                  >
                    <LogOut className="w-4 h-4 md:w-5 md:h-5" />
                  </Button>
                </div>
              </div>
            </div>
          </header>

          {/* Content */}
          <div
            data-tour-scroll
            className={cn(
              // one consistent inset for every module (modules no longer add their own p-6 on top)
              "flex-1 overflow-y-auto p-3 md:p-6 lg:px-8 lg:py-6 scrollbar-none custom-scrollbar",
              // the tour's narration bar is fixed over the bottom of this area —
              // reserve enough room that nothing (least of all the CTA) hides under it
              // identical in and out of the tour: the tour is an overlay, never a layout change
              "pb-10",
            )}
          >
            <div className="max-w-[1600px] mx-auto" data-tour="module-content">
              {isLoading ? (
                <div className="flex h-[60vh] items-center justify-center">
                  <div className="flex flex-col items-center gap-6">
                    <div className="relative">
                      <div className="w-16 h-16 border-2 border-emerald/20 rounded-full" />
                      <div className="w-16 h-16 border-t-2 border-emerald rounded-full animate-spin absolute top-0 left-0" />
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div className="w-2 h-2 bg-emerald rounded-full animate-ping" />
                      </div>
                    </div>
                    <div className="flex flex-col items-center">
                      <p className="text-silver font-outfit text-lg tracking-widest uppercase animate-pulse">Sinhronizacija</p>
                      <p className="text-zinc-500 text-xs mt-1">Učitavanje Vaših kontakata...</p>
                    </div>
                  </div>
                </div>
              ) : effectiveClientId ? (
                // During the tour: fade only. A 24px slide-in moved every target out from
                // under the highlight for a full second after each step began.
                <div className={cn("animate-in fade-in fill-mode-forwards", tourActive ? "duration-300" : "slide-in-from-bottom-6 duration-1000 ease-out")}>
                  {renderModule()}
                </div>
              ) : (
                <div className="flex h-full items-center justify-center glass-card p-8 rounded-3xl">
                  <p className="text-zinc-500 italic font-light tracking-wide text-sm text-center">Povezivanje sa Vašim nalogom...</p>
                </div>
              )}
            </div>
          </div>

          {/* Mobile bottom nav */}
          {isAuthenticated && filteredModules.length > 0 && (
            <div className="md:hidden shrink-0 border-t border-white/5 bg-obsidian/80 backdrop-blur-xl">
              <div className="flex overflow-x-auto scrollbar-none px-2 py-2 gap-1">
                {filteredModules.map(mod => {
                  const Icon = mod.icon
                  const isActive = activeModule === mod.key
                  return (
                    <button
                      key={mod.key}
                      onClick={() => changeView(mod.key)}
                      className={cn(
                        "flex flex-col items-center gap-1 px-3 py-2 rounded-xl shrink-0 transition-all duration-200 min-w-[60px]",
                        isActive
                          ? "bg-emerald text-obsidian"
                          : "text-zinc-500 hover:text-white hover:bg-white/5"
                      )}
                    >
                      <Icon className="w-4 h-4" />
                      <span className="text-[9px] font-bold uppercase tracking-wide leading-none whitespace-nowrap">
                        {mod.displayName.split(' ')[0]}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Decorative Blur Orbs */}
      <div className="fixed -top-24 -left-24 w-96 h-96 bg-emerald/10 rounded-full blur-[120px] pointer-events-none animate-glow" />
      <div className="fixed -bottom-24 -right-24 w-96 h-96 bg-emerald/5 rounded-full blur-[100px] pointer-events-none" style={{ animationDelay: '1s' }} />

      {/* ── Intervencija toast stack ──────────────────────────────────────── */}
      <div className="fixed bottom-6 right-4 md:right-6 z-[200] flex flex-col gap-2 pointer-events-none">
        <AnimatePresence>
          {intervencijaToasts.map(toast => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, x: 40, scale: 0.95 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40, scale: 0.95 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-white/10 bg-[#0e1116]/95 backdrop-blur-xl shadow-2xl px-4 py-3 min-w-[260px] max-w-[320px] cursor-pointer"
              style={{ borderLeft: `3px solid ${toast.color}` }}
              onClick={() => {
                changeView('social-chatbot')
                setIntervencijaToasts(p => p.filter(t => t.id !== toast.id))
              }}
            >
              <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                style={{ background: `${toast.color}15`, border: `1px solid ${toast.color}25` }}>
                <Activity className="w-4 h-4" style={{ color: toast.color }} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: toast.color }}>Intervencija</p>
                <p className="text-sm font-semibold text-white mt-0.5">{toast.brandName}</p>
                <p className="text-[11px] text-zinc-500 mt-0.5">Kupac čeka vaš odgovor · tapnite da otvorite</p>
              </div>
              <button
                className="text-zinc-600 hover:text-zinc-300 shrink-0 mt-0.5 p-0.5"
                onClick={e => { e.stopPropagation(); setIntervencijaToasts(p => p.filter(t => t.id !== toast.id)) }}
              >
                <XIcon className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {showOnboarding && onboardingPhase === 'intro' && (
        <IntroStep brandColor={accent} clientName={clientName} niche={demoNiche} artUrl={(onboardingCopy as any)?.intro_art ?? null} logoUrl={(onboardingCopy as any)?.brand_logo ?? null} inStore={!!(onboardingCopy as any)?.business_sheet?.flows?.inStore && !(onboardingCopy as any)?.business_sheet?.flows?.orderTracking} stays={!!(onboardingCopy as any)?.business_sheet?.flows?.stays} onNext={() => setOnboardingPhase('tour')} />
      )}
      {showOnboarding && onboardingPhase === 'tour' && (
        <TourFocus beats={focusBeatsFor(tourSlot)} follow={focusFollowFor(tourSlot)} brandColor={accent} beatKey={tourSlot ?? ""} scrollSelector="[data-tour-scroll]" />
      )}
      {showOnboarding && onboardingPhase === 'tour' && (
        <OnboardingTour
          modules={filteredModules}
          clientName={clientName}
          niche={demoNiche}
          brandColor={accent}
          onNavigate={(key) => setActiveModule(key as ModuleKey)}
          onPlayback={setInboxPlayback}
          onSlot={setTourSlot}
          onComplete={() => { setInboxPlayback(false); markOnboarded() }}
          flows={(onboardingCopy as any)?.business_sheet?.flows ?? null}
        />
      )}
    </div>
  )
}
