import {LicenseGate} from "./Activation.jsx";
import "./goods-theme.css";
import { Moon as HomeMoon, Sun as HomeSun, ChevronRight as ReturnArrow, ShoppingBag as BrandBag, FileBarChart as ReportsIcon } from "lucide-react";
import "./hub.css";
import { dzd } from "./pos/pos-utils.js";
import React,{useEffect,useState} from "react";
import { observeAppLayout } from "./smart-layout-engine.js";
import {createRoot} from "react-dom/client";
import {Bell,CircleHelp,LogOut,Home,ShoppingCart,Settings,Users,Package,Boxes,Warehouse,BarChart3,UserRound,FileText,Cloud,ReceiptText,AlertTriangle,TrendingUp,ChevronLeft,ChevronDown,ChevronUp,CalendarDays,Clock3,RefreshCw,Info,Tags,Ruler,ScanBarcode,ClipboardList,ClipboardCheck,Printer,Scale,Smartphone} from "lucide-react";
import "./styles.css";import {subscribeDataChanged,affectsDomains,DATA_DOMAINS,emitDataChanged} from "./data-events.js";import "./topbar-fix.css";import "./dashboard.css";import "./dashboard-five-cards.css";import {api,apiEnabled,logout} from "./api-client.js";import LoginView from "./LoginView.jsx";import CloudDevicesView,{CloudInstallationRekey} from "./CloudDevicesView.jsx";import "./login.css";import ProductsView from "./ProductsView.jsx";import {CatalogView} from "./CatalogSettingsView.jsx";import BarcodeView from "./BarcodeView.jsx";import InventoryView from "./InventoryView.jsx";import InventoryMovementsView from "./InventoryMovementsView.jsx";import InventoryHistoryView from "./InventoryHistoryView.jsx";import InventoryCountView from "./InventoryCountView.jsx";import CustomersView from "./CustomersView.jsx";import ReportsView from "./ReportsView.jsx";import BackupView from "./BackupView.jsx";import SettingsView from "./SettingsView.jsx";import DiagnosticsView from "./DiagnosticsView.jsx";import UsersPermissionsView from "./UsersPermissionsView.jsx";import ExpensesView from "./ExpensesView.jsx";import ExcelImportView from "./ExcelImportView.jsx";import SalesView from "./SalesView.jsx";import POSView from "./POSView.jsx";import PrinterManager from "./PrinterManager.jsx";import ZakatView from "./ZakatView.jsx";import "./products.css";import "./catalog.css";import "./inventory.css";import "./inventory-movements.css";import "./customers.css";import "./reports.css";import "./backup.css";import "./settings.css";import "./users.css";import "./permissions.css";import "./users-permissions.css";import "./expenses.css";import "./sales.css";import "./responsive-ui.css";import "./zakat.css";
import "./no-visible-scrollbars.css";import "./home-shell.css";
import "./tv-compact.css";
import { chartScale } from "./chart-scale.js";
const menu=[{label:"المستخدمون والصلاحيات",key:"users-permissions",Icon:Users},{label:"أجهزة الهواتف",key:"cloud-devices",Icon:Smartphone},{label:"السلع",key:"products",Icon:Package},{label:"المخزون",key:"inventory",Icon:Warehouse,children:[["حركات المخزون","inventory-movements",ClipboardList]]},{label:"الجرد",key:"stocktake",Icon:ClipboardCheck},{label:"المبيعات",key:"sales",Icon:BarChart3},{label:"المصاريف",key:"expenses",Icon:ReceiptText},{label:"العملاء",key:"customers",Icon:UserRound},{label:"التقرير",key:"reports",Icon:ReportsIcon},{label:"الطباعة",key:"print",Icon:Printer},{label:"الإعدادات العامة",key:"settings",Icon:Settings}];
function Stat({title,value,unit="دج",note,kind,Icon}){const valueText=String(value??"");const valueClass=valueText.length>=11?"statValue statValueLong":valueText.length>=8?"statValue statValueMedium":"statValue";return <article className={`stat ${kind}`}><div className="statIcon"><Icon size={25}/></div><div className="statTitle">{title}</div><div className={valueClass} dir="ltr">{unit==="دج"?dzd(value):valueText}</div>{unit!=="دج"&&<div className="statUnit">{unit}</div>}{note&&<div className="statNote">{note}</div>}</article>}
function Chart({daily=[]}){const rows=daily.slice(-7);const values=rows.map(x=>Number(x.total||0));const {max,labels}=chartScale(values);const pts=rows.map((item,i)=>[45+(i*(528/Math.max(rows.length-1,1))),184-(values[i]/max)*154]);const line=pts.map(([x,y],i)=>`${i?'L':'M'} ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');const total=values.reduce((a,b)=>a+b,0);return <section className="panel chartPanel"><div className="panelHead"><div><h2>المبيعات خلال 7 أيام</h2><div className="legend"><i/> المبيعات (دج)</div></div></div><div className="chart"><div className="axis">{labels.map(x=><span key={x}>{x}</span>)}</div>{rows.length?<svg viewBox="0 0 620 215" preserveAspectRatio="none">{[30,52,74,96,118,140,162,184].map(y=><line key={y} x1="40" x2="610" y1={y} y2={y} className="grid"/>)}<path d={`${line} L ${pts[pts.length-1][0]} 190 L ${pts[0][0]} 190 Z`} className="area"/><path d={line} className="line"/>{pts.map(([x,y],i)=><g key={i}><circle cx={x} cy={y} r="5"/><text x={x} y={y-12} textAnchor="middle">{values[i].toLocaleString('en-US',{useGrouping:false})}</text><text x={x} y="210" textAnchor="middle" className="day">{new Date(rows[i].day||rows[i].sale_day).toLocaleDateString('ar-DZ',{weekday:'short'})}</text></g>)}</svg>:<div className="emptyReport">لا توجد مبيعات في آخر 7 أيام.</div>}</div><div className="chartFoot"><span>من PostgreSQL</span><strong>إجمالي المبيعات: <b>{dzd(total)}</b></strong></div></section>}
function Operations({items=[]}){return <section className="panel ops"><div className="panelHead"><h2>آخر العمليات</h2></div>{items.length?items.map(item=><div className="operation" key={item.id||item.invoice}><div className="opIcon"><ShoppingCart size={19}/></div><div><strong>عملية بيع</strong><small>فاتورة {item.invoice}</small></div><b>{dzd(item.amount)}</b><span>{new Date(item.createdAt).toLocaleString('ar-DZ')} ◷</span></div>):<div className="emptyReport">لا توجد عمليات بيع.</div>}</section>}
function Dashboard(){const[remote,setRemote]=useState(null);const reload=React.useCallback(()=>{api(`/reports/dashboard?from=${encodeURIComponent(new Date(new Date().setHours(0,0,0,0)).toISOString())}`).then(setRemote).catch(()=>setRemote(null));},[]);useEffect(()=>{reload();const off=subscribeDataChanged((event)=>{if(affectsDomains(event,[DATA_DOMAINS.SALES,DATA_DOMAINS.INVENTORY,DATA_DOMAINS.CUSTOMERS,DATA_DOMAINS.EXPENSES,DATA_DOMAINS.REPORTS]))reload();});return()=>off?.();},[reload]);const inventoryValue=Number(remote?.inventoryValue||0);const lowStockCount=Number(remote?.low||0);const salesTotal=Number(remote?.sales?.total||0);const salesCount=Number(remote?.sales?.count||0);const itemsSold=Number(remote?.items?.quantity||0);const profit=Number(remote?.netProfit??remote?.profit??0);const s={todaySales:salesTotal,salesCount,itemsSold,todayProfit:profit,inventoryValue,lowStockCount};return <><section className="statsRow"><Stat title="مبيعات اليوم" value={s.todaySales} kind="green" Icon={ShoppingCart}/><Stat title="ربح اليوم" value={s.todayProfit} kind="purple" Icon={TrendingUp}/><article className="stat blue statOpsItems"><div className="statIcon"><ShoppingCart size={25}/></div><div className="statTitle">العمليات والقطع المباعة</div><div className="statDual"><div><strong>{s.salesCount}</strong><span>عملية</span></div><div><strong>{s.itemsSold}</strong><span>قطعة</span></div></div></article><Stat title="متوسط قيمة البيع" value={(s.salesCount?s.todaySales/s.salesCount:0)} kind="blue" Icon={ReceiptText}/><article className="stat warning"><div className="statIcon"><AlertTriangle/></div><div className="statTitle">سلع منخفضة المخزون</div><div className="statValue">{s.lowStockCount}</div><div className="statUnit">سلع</div><button className="link">عرض السلع <ChevronLeft size={15}/></button></article></section><section className="mainGrid"><Operations items={remote?.operations||[]}/><Chart daily={remote?.daily||[]}/></section><section className="bottom"><article className="notice stock"><div className="noticeIcon"><Bell/></div><div><h3>تنبيهات المخزون</h3><strong>{s.lowStockCount} سلع منخفضة المخزون</strong><p>يجب إعادة الطلب لتجنب نفاد المخزون</p></div><button>عرض السلع <ChevronLeft size={15}/></button></article><article className="notice tip"><div className="noticeIcon"><BarChart3/></div><div><h3>نصيحة اليوم</h3><p>تعتمد الأرقام عند تفعيل PostgreSQL على البيانات الحقيقية.</p></div><Info/></article></section></>}
function ZakatReminderBanner(){
  const [notice,setNotice]=useState(null);
  useEffect(()=>{
    let alive=true;
    const load=()=>api('/zakat/overview').then(data=>{
      if(alive&&['approaching','eligible'].includes(data?.schedule?.status))setNotice(data.schedule);
      else if(alive)setNotice(null);
    }).catch(()=>{});
    load();
    const off=subscribeDataChanged(event=>{
      if(affectsDomains(event,[DATA_DOMAINS.SALES,DATA_DOMAINS.INVENTORY,DATA_DOMAINS.CUSTOMERS,DATA_DOMAINS.PRODUCTS]))load();
    });
    return()=>{alive=false;off?.();};
  },[]);
  if(!notice)return null;
  const eligible=notice.status==='eligible';
  return <button type="button" className={`zakatHomeReminder${eligible?' isEligible':''}`} onClick={()=>window.dispatchEvent(new CustomEvent('app:navigate',{detail:{key:'zakat'}}))}>
    <span className="zakatHomeReminderIcon"><Scale size={21}/></span>
    <span><strong>{eligible?'حان موعد مراجعة الزكاة':'اقترب موعد مراجعة الزكاة'}</strong><small>{eligible?'اكتمل الحول وتحقق النصاب؛ افتح صفحة الزكاة لحساب المبلغ.':`متبقي ${notice.daysRemaining} يومًا على موعد المراجعة.`}</small></span>
    <ChevronLeft size={18}/>
  </button>;
}
function Placeholder({title}){return <div className="title"><h1>{title}</h1><p>سيتم بناء هذا القسم في المرحلة التالية.</p></div>}
function openPOS(){const url=new URL(window.location.href);url.searchParams.set("pos","1");url.searchParams.delete("edit");const w=window.open(url.toString(),"bazaar-pos","resizable=yes,scrollbars=no");if(w)w.focus()}
import { useAppearance, useDisplayPreference } from "./useAppearance.js";
import "./appearance.css";
function HomeCard({label,Icon,onClick,accent=false,description,className=""}){return <button type="button" className={`hubCard${accent?' hubCardAccent':''} ${className}`.trim()} onClick={onClick}><span className="hubCardIcon"><Icon size={28}/></span><span className="hubCardText"><strong>{label}</strong>{description&&<small>{description}</small>}</span><span className="hubCardArrow"><ChevronLeft size={18}/></span></button>}
function renderView(view){switch(view){case"dashboard":return <Dashboard/>;case"products":return <ProductsView/>;case"add-product":return <ProductsView autoOpen/>;case"categories":case"units":return <CatalogView/>;case"barcode":return <BarcodeView/>;case"excel-import":return <ExcelImportView/>;case"inventory":return <InventoryView/>;case"inventory-movements":return <InventoryMovementsView/>;case"inventory-history":return <InventoryHistoryView/>;case"stocktake":return <InventoryCountView/>;case"sales":return <SalesView/>;case"customers":return <CustomersView/>;case"reports":return <ReportsView/>;case"zakat":return <ZakatView/>;case"print":return <PrinterManager/>;case"backup":return <BackupView/>;case"diagnostics":return <DiagnosticsView/>;case"users-permissions":return <UsersPermissionsView/>;case"care-rekey":return <LicenseGate product="phone"><div className="cloudDevicesView" dir="rtl"><CloudInstallationRekey reload={async()=>{}}/></div></LicenseGate>;case"cloud-devices":return <LicenseGate product="phone"><CloudDevicesView/></LicenseGate>;case"expenses":return <ExpensesView/>;default:return <Placeholder title={homeCards.find(x=>x.key===view)?.label || menu.find(x=>x.key===view)?.label||"القسم"}/>}}
const storeKey = "payzina.storeName:" + (import.meta.env.VITE_API_URL || "desktop");
function useStoreName(canLoad){
  const [name,setName]=useDisplayPreference(storeKey,"");
  useEffect(()=>{
    if(!canLoad || !apiEnabled()) return;
    let active=true;
    function update(settings){
      const store=settings?.store;
      const value=store?.store_name?.trim() || settings?.shop_name?.trim() || store?.owner_name?.trim() || "";
      setName(value);
    }
    function saved(event){ active=false; update(event.detail); }
    window.addEventListener("store:updated",saved);
    api("/settings").then(settings=>{if(active) update(settings)}).catch(()=>{/* Keep the cached display name offline. */});
    return ()=>{
      active=false;
      window.removeEventListener("store:updated",saved);
    };
  },[canLoad,setName]);
  useEffect(()=>{document.title=name || "نظام إدارة المتجر"},[name]);
  return name || "المحل";
}
function HomeStatus(){const[now,setNow]=useState(new Date());const[serverOnline,setServerOnline]=useState(null);const[lastCheck,setLastCheck]=useState(null);useEffect(()=>{const id=setInterval(()=>setNow(new Date()),1000);return()=>clearInterval(id)},[]);useEffect(()=>{let alive=true;const check=async()=>{try{await api("/health",{timeoutMs:5000});if(!alive)return;setServerOnline(true);const stamp=new Date();setLastCheck(stamp)}catch{if(alive)setServerOnline(false)}};check();const id=setInterval(check,30000);const onOnline=()=>check();const onOffline=()=>setServerOnline(false);window.addEventListener("online",onOnline);window.addEventListener("offline",onOffline);return()=>{alive=false;clearInterval(id);window.removeEventListener("online",onOnline);window.removeEventListener("offline",onOffline)}},[]);const browserOnline=typeof navigator==="undefined"?true:navigator.onLine;const systemOnline=browserOnline&&serverOnline===true;const syncText=lastCheck?lastCheck.toLocaleTimeString("ar-DZ",{hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false}):"لم تتم المزامنة";return <div className="hubStatus hubStatusSingleRow"><article className="hubStatusCard"><span className="hubStatusIcon hubStatusPurple"><Clock3 size={24}/></span><span><small>الوقت</small><strong className="hubClock">{now.toLocaleTimeString("ar-DZ",{hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false})}</strong></span></article><article className="hubStatusCard"><span className="hubStatusIcon hubStatusBlue"><CalendarDays size={24}/></span><span><small>التاريخ</small><strong>
  {`${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/${String(now.getDate()).padStart(2, "0")}`}
</strong></span></article><article className="hubStatusCard"><span className="hubStatusIcon hubStatusBlue"><RefreshCw size={24}/></span><span><small>آخر فحص اتصال</small><strong>{syncText}</strong></span></article><article className="hubStatusCard"><span className="hubStatusIcon hubStatusGreen"><span className="hubPulse"/><RefreshCw size={24}/></span><span><small>حالة النظام</small><strong className={systemOnline?"online":"offline"}>{systemOnline?"متصل":"غير متصل"}</strong></span></article></div>}
function hideAccidentalDashboardPink(){
  const root=document.querySelector(".fullViewStage");
  if(!root)return;
  root.querySelectorAll("svg,div,span,section,article").forEach(el=>{
    if(el.closest(".salesDonut,.periodSummaryDonut,.topSellingDonut"))return;
    const r=el.getBoundingClientRect();
    if(r.width<500 || r.height<35)return;
    const cs=getComputedStyle(el);
    const bg=cs.backgroundColor.replace(/\s/g,"");
    const fill=cs.fill.replace(/\s/g,"");
    const stroke=cs.stroke.replace(/\s/g,"");
    const pink=/rgb\(237,27,104\)|rgb\(233,30,99\)|#ed1b68|#e91e63/i;
    if((pink.test(bg)||pink.test(fill)||pink.test(stroke)) && (cs.position==="fixed"||cs.position==="absolute"||el.tagName.toLowerCase()==="svg")){
      el.style.setProperty("display","none","important");
      el.setAttribute("data-hidden-dashboard-decoration","1");
    }
  });
}

import StockShortageAlert from "./StockShortageAlert.jsx";
function App(){
  const [homeDark,toggleHomeTheme]=useAppearance();
  useEffect(()=>{
    // Remove any legacy plaintext bearer token left by earlier desktop versions.
    try{localStorage.removeItem('bazaar_api_token')}catch{}
  },[]);
  const [auth,setAuth]=useState(false);
  const [initialSetup,setInitialSetup]=useState(false);
  const isPos=new URLSearchParams(window.location.search).get("pos")==="1";
  const storeName=useStoreName(auth || isPos);
  if(isPos)return <POSView dayMode={!homeDark} toggleTheme={toggleHomeTheme}/>;
const[view,setView]=useState(null),[mustChangePassword,setMustChangePassword]=useState(false),[showDiagnostics,setShowDiagnostics]=useState(false);useEffect(()=>observeAppLayout(),[]);  useEffect(()=>{if(view!=="reports")return; hideAccidentalDashboardPink(); const id=setInterval(hideAccidentalDashboardPink,250); const observer=new MutationObserver(hideAccidentalDashboardPink); observer.observe(document.body,{subtree:true,childList:true,attributes:true}); return()=>{clearInterval(id);observer.disconnect()};},[view]);
  useEffect(()=>{
    const handler=e=>{const key=e?.detail?.key;if(key==="diagnostics"){setShowDiagnostics(true);return}if(key)setView(key)};
    const authExpired=()=>{
      setInitialSetup(false);
      setAuth(false);
      setView(null);
    };
    window.addEventListener("app:navigate",handler);
    window.addEventListener("auth:expired",authExpired);
    return()=>{
      window.removeEventListener("app:navigate",handler);
      window.removeEventListener("auth:expired",authExpired);
    };
  },[]);
  const finishLogin=async()=>{
    try{
      const setup=await api('/setup/status');
      setInitialSetup(Boolean(setup?.needsSetup));
      if(setup?.needsSetup)setView('settings');
      else setView(null);
    }catch(error){
      if(error.status===401)return;
      setView('settings');
    }
    setMustChangePassword(false);
    setAuth(true);
  };
  useEffect(()=>{
    if(!auth||mustChangePassword||!apiEnabled())return;
    let stopped=false,timer;
    async function refreshCare(){
      try{const result=await api('/cloud/care');if(result?.enabled===false)return;}catch(e){if(e.status===403)return;}
      if(!stopped)timer=setTimeout(refreshCare,120000);
    }
    void refreshCare();
    return ()=>{stopped=true;clearTimeout(timer)};
  },[auth,mustChangePassword]);
  useEffect(()=>{
    if(!auth||initialSetup||mustChangePassword)return;
    return window.desktopAPI?.onCareRequest?.(()=>{
      if(window.confirm('فتح إصلاح اعتماد Windows من PayZina Care؟ ستغادر الصفحة الحالية.'))setView('care-rekey');
    });
  },[auth,initialSetup,mustChangePassword]);
  const handleLoginSuccess=async user=>{
    if(user?.mustChangePassword){setMustChangePassword(true);setAuth(true);return;}
    await finishLogin();
  };
  if(apiEnabled()&&!auth)return <><WindowBar title="تسجيل الدخول"/><LoginView dark={homeDark} toggleTheme={toggleHomeTheme} storeName={storeName} onSuccess={handleLoginSuccess}/></>;if(mustChangePassword)return <SettingsView mustChangePassword windowBar={<WindowBar title="تغيير كلمة المرور"/>} onPasswordChanged={finishLogin}/>;if(initialSetup)return <>
    <WindowBar title="معلومات المحل"/>
    <div className="setupStage"><SettingsView initialSetup onSetupComplete={()=>{setInitialSetup(false);setView(null);}}/></div>
  </>;
  const go=key=>setView(key);const homeCards=[{label:"نقطة البيع",key:"pos",Icon:ShoppingCart,description:"إتمام عمليات البيع"},{label:"السلع",key:"products",Icon:Package,description:"المنتجات والتصنيفات"},{label:"المخزون",key:"inventory",Icon:Warehouse,description:"المخزون والحركات"},{label:"المبيعات",key:"sales",Icon:BarChart3,description:"الفواتير والمبيعات"},{label:"العملاء",key:"customers",Icon:UserRound,description:"العملاء والديون"},{label:"المصاريف",key:"expenses",Icon:ReceiptText,description:"المصاريف"},{label:"الجرد",key:"stocktake",Icon:ClipboardCheck,description:"جرد المخزون ومطابقته",className:"hubCardStocktake"},{label:"التقارير",key:"reports",Icon:ReportsIcon,description:"الإحصائيات والتحليل والتقارير"},{label:"الطباعة",key:"print",Icon:Printer,description:"الطابعات والإعدادات"},{label:"المستخدم والصلاحيات",key:"users-permissions",Icon:Users,description:"إدارة المستخدمين والصلاحيات"},{label:"تفعيل هواتف",key:"cloud-devices",Icon:Smartphone,description:"مراجعة طلبات الهواتف"},{label:"الإعدادات العامة",key:"settings",Icon:Settings,description:"إعدادات النظام"}];return <div className="homeShell">{view===null?<main className="hubStage" data-theme={homeDark?"night":"day"}>
      <div className="hubHero"><CaptionControls/>
        <div className="hubBrand"><BrandBag size={29}/><b dir="auto" title={storeName}>{storeName}</b></div><div className="hubGreeting">بسم الله، توكلت على الله، ولا حول ولا قوة إلا بالله</div>
        <button className="hubToggle" type="button" onClick={toggleHomeTheme}>
          {homeDark?<><HomeSun size={18}/>نهاري</>:<><HomeMoon size={18}/>ليلي</>}
        </button>
        <HomeStatus/>
      </div>
      <ZakatReminderBanner/>
      <div className="hubSections">
        {["البيع والمخزون", "العملاء والعمليات", "إدارة النظام"].map((title,index)=>(
          <section key={title}>
            <h2>{title}</h2>
            <div className="hubGrid">
              {homeCards.slice(index*4,index*4+4).map(({key:cardKey,...card})=>(
                <HomeCard key={cardKey} {...card} accent={cardKey==="pos"}
                  onClick={cardKey==="pos"?openPOS:()=>go(cardKey)}/>
              ))}
            </div>
          </section>
        ))}
      </div>
</main>:<main className="fullViewStage" data-goods={view==="products" ? (homeDark?"night":"day") : undefined}><div className="fullViewHeader"><CaptionControls/><button type="button" className="backHome" onClick={()=>setView(view==="inventory-movements"||view==="inventory-history"?"inventory":null)}><ReturnArrow size={19}/> رجوع</button><div className="fullViewTitle"><strong>{(view==="care-rekey"?"إصلاح اعتماد Windows":view==="zakat"?"الزكاة":view==="categories"||view==="units"?"التصنيفات والوحدات":homeCards.find(x=>x.key===view)?.label || menu.find(x=>x.key===view)?.label)||(view==="inventory-movements"?"حركات المخزون":view==="inventory-history"?"سجل حركات المخزون":"القسم")}</strong></div></div><div className="fullViewBody">{view==="settings"?<SettingsView onSetupComplete={()=>setView(null)}/>:renderView(view)}</div></main>}{showDiagnostics&&<DiagnosticsView onClose={()=>setShowDiagnostics(false)}/>}</div>}
import "./window-bar.css";
const customCaption = Boolean(window.desktopAPI?.nativeTitleBar && window.desktopAPI?.captionAction);
function WindowBar({title}){
  return customCaption ? <div className="desktopWindowBar"><CaptionControls/>{title}</div> : null;
}
function CaptionControls(){
  const [maximized,setMaximized]=useState(false);
  const api=window.desktopAPI;
  useEffect(()=>{
    if(!api?.captionAction)return;
    const sync=()=>api.captionAction("state").then(setMaximized).catch(()=>{});
    sync();window.addEventListener("resize",sync);
    return()=>window.removeEventListener("resize",sync);
  },[]);
  if(!customCaption)return null;
  const act=action=>api.captionAction(action).then(setMaximized).catch(()=>{});
  return <div className="captionControls" role="group" aria-label="التحكم بالنافذة" dir="ltr">
    <button className="captionClose" title="إغلاق" aria-label="إغلاق" onClick={()=>act("close")}><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    <button title={maximized?"استعادة":"تكبير"} aria-label={maximized?"استعادة":"تكبير"} onClick={()=>act("toggle-maximize")}><svg viewBox="0 0 24 24">{maximized?<path d="M8 5h11v11h-3M5 8h11v11H5z"/>:<rect x="5" y="5" width="14" height="14" rx="1"/>}</svg></button>
    <button title="تصغير" aria-label="تصغير" onClick={()=>act("minimize")}><svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg></button>
  </div>;
}
if (customCaption) document.documentElement.classList.add("customCaption");
createRoot(document.getElementById("root")).render(<LicenseGate product="desktop" bar={<WindowBar title="تفعيل البرنامج"/>}><App/><StockShortageAlert/></LicenseGate>);
import("./barcode-input-fix.js");
