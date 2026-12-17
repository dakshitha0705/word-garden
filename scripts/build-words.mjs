// Generates src/data/words.json from the compact translation table below.
// Each language line lists the concepts in a fixed order, grouped by element
// with " / " and separated inside a group by "|". The script validates counts
// so a missing or extra translation can't silently shift words between elements.
//
// Run: node scripts/build-words.mjs
import { writeFileSync, mkdirSync } from 'node:fs';

const ELEMENTS = [
  ['stones', ['stone', 'path', 'journey', 'step', 'home is near']],
  ['grass', ['moss', 'grass', 'green', 'grow', 'soft']],
  ['walls', ['home', 'warmth', 'shelter', 'family', 'belong']],
  ['roof', ['roof', 'rain', 'safe', 'rest']],
  ['door', ['welcome', 'come in', 'open', 'hello']],
  ['windows', ['light', 'look', 'dream', 'morning']],
  ['trees', ['tree', 'leaf', 'shade', 'roots', 'breathe']],
  ['lavender', ['lavender', 'calm', 'scent', 'quiet']],
  ['roses', ['rose', 'love', 'petal', 'bloom', 'I love you']],
  ['flowers', ['flower', 'colour', 'joy', 'spring', 'sunshine']],
  ['sky', ['sky', 'cloud', 'sun', 'hope', 'forever']],
];

// 42 languages
const T = {
  en: `stone|path|journey|step|home is near / moss|grass|green|grow|soft / home|warmth|shelter|family|belong / roof|rain|safe|rest / welcome|come in|open|hello / light|look|dream|morning / tree|leaf|shade|roots|breathe / lavender|calm|scent|quiet / rose|love|petal|bloom|I love you / flower|colour|joy|spring|sunshine / sky|cloud|sun|hope|forever`,
  es: `piedra|sendero|viaje|paso|el hogar está cerca / musgo|hierba|verde|crecer|suave / hogar|calidez|refugio|familia|pertenecer / tejado|lluvia|seguro|descanso / bienvenido|pasa|abierto|hola / luz|mirar|sueño|mañana / árbol|hoja|sombra|raíces|respirar / lavanda|calma|aroma|silencio / rosa|amor|pétalo|florecer|te amo / flor|color|alegría|primavera|luz del sol / cielo|nube|sol|esperanza|para siempre`,
  fr: `pierre|chemin|voyage|pas|la maison est tout près / mousse|herbe|vert|grandir|doux / foyer|chaleur|abri|famille|appartenir / toit|pluie|en sécurité|repos / bienvenue|entrez|ouvert|bonjour / lumière|regarder|rêve|matin / arbre|feuille|ombre|racines|respirer / lavande|calme|parfum|silence / rose|amour|pétale|fleurir|je t'aime / fleur|couleur|joie|printemps|lumière du soleil / ciel|nuage|soleil|espoir|pour toujours`,
  de: `Stein|Pfad|Reise|Schritt|Zuhause ist nah / Moos|Gras|grün|wachsen|weich / Zuhause|Wärme|Schutz|Familie|dazugehören / Dach|Regen|sicher|Ruhe / willkommen|komm herein|offen|hallo / Licht|schauen|Traum|Morgen / Baum|Blatt|Schatten|Wurzeln|atmen / Lavendel|Gelassenheit|Duft|Stille / Rose|Liebe|Blütenblatt|blühen|ich liebe dich / Blume|Farbe|Freude|Frühling|Sonnenschein / Himmel|Wolke|Sonne|Hoffnung|für immer`,
  it: `pietra|sentiero|viaggio|passo|casa è vicina / muschio|erba|verde|crescere|morbido / casa|calore|riparo|famiglia|appartenere / tetto|pioggia|al sicuro|riposo / benvenuto|entra|aperto|ciao / luce|guardare|sogno|mattina / albero|foglia|ombra|radici|respirare / lavanda|calma|profumo|quiete / rosa|amore|petalo|fiorire|ti amo / fiore|colore|gioia|primavera|luce del sole / cielo|nuvola|sole|speranza|per sempre`,
  pt: `pedra|caminho|jornada|passo|o lar está perto / musgo|grama|verde|crescer|macio / lar|calor|abrigo|família|pertencer / telhado|chuva|seguro|descanso / bem-vindo|entre|aberto|olá / luz|olhar|sonho|manhã / árvore|folha|sombra|raízes|respirar / lavanda|calma|perfume|silêncio / rosa|amor|pétala|florescer|eu te amo / flor|cor|alegria|primavera|luz do sol / céu|nuvem|sol|esperança|para sempre`,
  nl: `steen|pad|reis|stap|thuis is dichtbij / mos|gras|groen|groeien|zacht / thuis|warmte|onderdak|gezin|erbij horen / dak|regen|veilig|rust / welkom|kom binnen|open|hallo / licht|kijken|droom|ochtend / boom|blad|schaduw|wortels|ademen / lavendel|kalmte|geur|stilte / roos|liefde|bloemblad|bloeien|ik hou van jou / bloem|kleur|vreugde|lente|zonneschijn / lucht|wolk|zon|hoop|voor altijd`,
  sv: `sten|stig|resa|steg|hemmet är nära / mossa|gräs|grön|växa|mjuk / hem|värme|skydd|familj|höra hemma / tak|regn|trygg|vila / välkommen|kom in|öppen|hej / ljus|titta|dröm|morgon / träd|löv|skugga|rötter|andas / lavendel|lugn|doft|stillhet / ros|kärlek|kronblad|blomstra|jag älskar dig / blomma|färg|glädje|vår|solsken / himmel|moln|sol|hopp|för alltid`,
  nb: `stein|sti|reise|steg|snart hjemme / mose|gress|grønn|vokse|myk / hjem|varme|ly|familie|høre til / tak|regn|trygg|hvile / velkommen|kom inn|åpen|hei / lys|se|drøm|morgen / tre|blad|skygge|røtter|puste / lavendel|ro|duft|stillhet / rose|kjærlighet|kronblad|blomstre|jeg elsker deg / blomst|farge|glede|vår|solskinn / himmel|sky|sol|håp|for alltid`,
  da: `sten|sti|rejse|skridt|snart hjemme / mos|græs|grøn|vokse|blød / hjem|varme|ly|familie|høre til / tag|regn|tryg|hvile / velkommen|kom ind|åben|hej / lys|se|drøm|morgen / træ|blad|skygge|rødder|ånde / lavendel|ro|duft|stilhed / rose|kærlighed|kronblad|blomstre|jeg elsker dig / blomst|farve|glæde|forår|solskin / himmel|sky|sol|håb|for evigt`,
  fi: `kivi|polku|matka|askel|koti on lähellä / sammal|ruoho|vihreä|kasvaa|pehmeä / koti|lämpö|suoja|perhe|kuulua / katto|sade|turvassa|lepo / tervetuloa|tule sisään|auki|hei / valo|katso|unelma|aamu / puu|lehti|varjo|juuret|hengittää / laventeli|tyyneys|tuoksu|hiljaisuus / ruusu|rakkaus|terälehti|kukkia|rakastan sinua / kukka|väri|ilo|kevät|auringonpaiste / taivas|pilvi|aurinko|toivo|ikuisesti`,
  pl: `kamień|ścieżka|podróż|krok|dom jest blisko / mech|trawa|zielony|rosnąć|miękki / dom|ciepło|schronienie|rodzina|należeć / dach|deszcz|bezpieczny|odpoczynek / witaj|wejdź|otwarte|cześć / światło|patrzeć|marzenie|poranek / drzewo|liść|cień|korzenie|oddychać / lawenda|spokój|zapach|cisza / róża|miłość|płatek|kwitnąć|kocham cię / kwiat|kolor|radość|wiosna|blask słońca / niebo|chmura|słońce|nadzieja|na zawsze`,
  cs: `kámen|stezka|cesta|krok|domov je blízko / mech|tráva|zelená|růst|měkký / domov|teplo|úkryt|rodina|patřit / střecha|déšť|v bezpečí|odpočinek / vítejte|pojďte dál|otevřeno|ahoj / světlo|dívat se|sen|ráno / strom|list|stín|kořeny|dýchat / levandule|klid|vůně|ticho / růže|láska|okvětní lístek|kvést|miluji tě / květina|barva|radost|jaro|sluneční svit / nebe|mrak|slunce|naděje|navždy`,
  hu: `kő|ösvény|utazás|lépés|közel az otthon / moha|fű|zöld|nőni|puha / otthon|melegség|menedék|család|tartozni / tető|eső|biztonságban|pihenés / isten hozott|gyere be|nyitva|szia / fény|nézni|álom|reggel / fa|levél|árnyék|gyökerek|lélegezni / levendula|nyugalom|illat|csend / rózsa|szerelem|szirom|virágozni|szeretlek / virág|szín|öröm|tavasz|napsütés / ég|felhő|nap|remény|örökké`,
  ro: `piatră|potecă|călătorie|pas|casa e aproape / mușchi|iarbă|verde|a crește|moale / cămin|căldură|adăpost|familie|a aparține / acoperiș|ploaie|în siguranță|odihnă / bun venit|intră|deschis|salut / lumină|privește|vis|dimineață / copac|frunză|umbră|rădăcini|a respira / lavandă|calm|parfum|liniște / trandafir|dragoste|petală|a înflori|te iubesc / floare|culoare|bucurie|primăvară|lumina soarelui / cer|nor|soare|speranță|pentru totdeauna`,
  el: `πέτρα|μονοπάτι|ταξίδι|βήμα|το σπίτι είναι κοντά / βρύα|γρασίδι|πράσινο|μεγαλώνω|απαλό / σπίτι|ζεστασιά|καταφύγιο|οικογένεια|ανήκω / στέγη|βροχή|ασφαλής|ξεκούραση / καλώς ήρθες|έλα μέσα|ανοιχτό|γεια σου / φως|κοίτα|όνειρο|πρωί / δέντρο|φύλλο|σκιά|ρίζες|αναπνέω / λεβάντα|ηρεμία|άρωμα|ησυχία / τριαντάφυλλο|αγάπη|πέταλο|ανθίζω|σ' αγαπώ / λουλούδι|χρώμα|χαρά|άνοιξη|λιακάδα / ουρανός|σύννεφο|ήλιος|ελπίδα|για πάντα`,
  ru: `камень|тропинка|путешествие|шаг|дом уже близко / мох|трава|зелёный|расти|мягкий / дом|тепло|приют|семья|принадлежать / крыша|дождь|безопасно|отдых / добро пожаловать|входите|открыто|привет / свет|смотреть|мечта|утро / дерево|лист|тень|корни|дышать / лаванда|спокойствие|аромат|тишина / роза|любовь|лепесток|цвести|я тебя люблю / цветок|цвет|радость|весна|солнечный свет / небо|облако|солнце|надежда|навсегда`,
  uk: `камінь|стежка|подорож|крок|дім уже близько / мох|трава|зелений|рости|м'який / дім|тепло|притулок|родина|належати / дах|дощ|безпечно|відпочинок / ласкаво просимо|заходьте|відчинено|привіт / світло|дивитися|мрія|ранок / дерево|листок|тінь|коріння|дихати / лаванда|спокій|аромат|тиша / троянда|кохання|пелюстка|цвісти|я тебе кохаю / квітка|колір|радість|весна|сонячне світло / небо|хмара|сонце|надія|назавжди`,
  tr: `taş|patika|yolculuk|adım|ev yakın / yosun|çimen|yeşil|büyümek|yumuşak / yuva|sıcaklık|sığınak|aile|ait olmak / çatı|yağmur|güvende|dinlenmek / hoş geldiniz|içeri gel|açık|merhaba / ışık|bakmak|hayal|sabah / ağaç|yaprak|gölge|kökler|nefes almak / lavanta|sakinlik|koku|sessizlik / gül|aşk|taç yaprak|çiçek açmak|seni seviyorum / çiçek|renk|neşe|bahar|güneş ışığı / gökyüzü|bulut|güneş|umut|sonsuza dek`,
  ar: `حجر|ممر|رحلة|خطوة|البيت قريب / طحلب|عشب|أخضر|ينمو|ناعم / منزل|دفء|مأوى|عائلة|انتماء / سقف|مطر|آمن|راحة / أهلاً وسهلاً|تفضل بالدخول|مفتوح|مرحبا / ضوء|انظر|حلم|صباح / شجرة|ورقة|ظل|جذور|تنفس / خزامى|هدوء|عبير|سكون / وردة|حب|بتلة|تفتح|أحبك / زهرة|لون|فرح|ربيع|أشعة الشمس / سماء|غيمة|شمس|أمل|إلى الأبد`,
  he: `אבן|שביל|מסע|צעד|הבית קרוב / טחב|דשא|ירוק|לצמוח|רך / בית|חום|מחסה|משפחה|שייכות / גג|גשם|בטוח|מנוחה / ברוכים הבאים|היכנסו|פתוח|שלום / אור|להביט|חלום|בוקר / עץ|עלה|צל|שורשים|לנשום / לבנדר|רוגע|ניחוח|שקט / ורד|אהבה|עלה כותרת|לפרוח|אני אוהב אותך / פרח|צבע|שמחה|אביב|אור שמש / שמיים|ענן|שמש|תקווה|לנצח`,
  fa: `سنگ|مسیر|سفر|قدم|خانه نزدیک است / خزه|چمن|سبز|رشد کردن|نرم / خانه|گرما|پناهگاه|خانواده|تعلق / سقف|باران|امن|استراحت / خوش آمدید|بفرمایید تو|باز|سلام / نور|نگاه|رویا|صبح / درخت|برگ|سایه|ریشه‌ها|نفس کشیدن / اسطوخودوس|آرامش|عطر|سکوت / گل سرخ|عشق|گلبرگ|شکفتن|دوستت دارم / گل|رنگ|شادی|بهار|آفتاب / آسمان|ابر|خورشید|امید|برای همیشه`,
  hi: `पत्थर|रास्ता|यात्रा|कदम|घर पास है / काई|घास|हरा|बढ़ना|मुलायम / घर|गर्माहट|आश्रय|परिवार|अपनापन / छत|बारिश|सुरक्षित|आराम / स्वागत है|अंदर आइए|खुला|नमस्ते / रोशनी|देखो|सपना|सुबह / पेड़|पत्ता|छाँव|जड़ें|साँस लो / लैवेंडर|शांति|खुशबू|ख़ामोशी / गुलाब|प्यार|पंखुड़ी|खिलना|मैं तुमसे प्यार करता हूँ / फूल|रंग|खुशी|वसंत|धूप / आसमान|बादल|सूरज|उम्मीद|हमेशा के लिए`,
  bn: `পাথর|পথ|যাত্রা|পদক্ষেপ|বাড়ি কাছেই / শ্যাওলা|ঘাস|সবুজ|বেড়ে ওঠা|নরম / বাড়ি|উষ্ণতা|আশ্রয়|পরিবার|আপন / ছাদ|বৃষ্টি|নিরাপদ|বিশ্রাম / স্বাগতম|ভেতরে এসো|খোলা|নমস্কার / আলো|দেখো|স্বপ্ন|সকাল / গাছ|পাতা|ছায়া|শিকড়|শ্বাস নাও / ল্যাভেন্ডার|শান্ত|সুগন্ধ|নীরবতা / গোলাপ|ভালোবাসা|পাপড়ি|ফোটা|আমি তোমাকে ভালোবাসি / ফুল|রং|আনন্দ|বসন্ত|রোদ / আকাশ|মেঘ|সূর্য|আশা|চিরকাল`,
  ta: `கல்|பாதை|பயணம்|அடி|வீடு அருகில் / பாசி|புல்|பச்சை|வளர்|மென்மை / வீடு|கதகதப்பு|தங்குமிடம்|குடும்பம்|சொந்தம் / கூரை|மழை|பாதுகாப்பு|ஓய்வு / வரவேற்கிறோம்|உள்ளே வாருங்கள்|திறந்திருக்கிறது|வணக்கம் / ஒளி|பார்|கனவு|காலை / மரம்|இலை|நிழல்|வேர்கள்|சுவாசி / லாவெண்டர்|அமைதி|நறுமணம்|நிசப்தம் / ரோஜா|அன்பு|இதழ்|மலர்தல்|நான் உன்னை காதலிக்கிறேன் / பூ|நிறம்|மகிழ்ச்சி|வசந்தம்|சூரிய ஒளி / வானம்|மேகம்|சூரியன்|நம்பிக்கை|என்றென்றும்`,
  te: `రాయి|దారి|ప్రయాణం|అడుగు|ఇల్లు దగ్గరే / నాచు|గడ్డి|ఆకుపచ్చ|పెరుగు|మెత్తని / ఇల్లు|వెచ్చదనం|ఆశ్రయం|కుటుంబం|సొంతం / పైకప్పు|వర్షం|సురక్షితం|విశ్రాంతి / స్వాగతం|లోపలికి రండి|తెరిచి ఉంది|నమస్కారం / వెలుగు|చూడు|కల|ఉదయం / చెట్టు|ఆకు|నీడ|వేర్లు|శ్వాసించు / లావెండర్|ప్రశాంతత|సువాసన|నిశ్శబ్దం / గులాబీ|ప్రేమ|పూరేకు|వికసించు|నేను నిన్ను ప్రేమిస్తున్నాను / పువ్వు|రంగు|ఆనందం|వసంతం|సూర్యరశ్మి / ఆకాశం|మేఘం|సూర్యుడు|ఆశ|ఎప్పటికీ`,
  kn: `ಕಲ್ಲು|ದಾರಿ|ಪ್ರಯಾಣ|ಹೆಜ್ಜೆ|ಮನೆ ಹತ್ತಿರ / ಪಾಚಿ|ಹುಲ್ಲು|ಹಸಿರು|ಬೆಳೆ|ಮೃದು / ಮನೆ|ಉಷ್ಣತೆ|ಆಶ್ರಯ|ಕುಟುಂಬ|ನಂಟು / ಛಾವಣಿ|ಮಳೆ|ಸುರಕ್ಷಿತ|ವಿಶ್ರಾಂತಿ / ಸ್ವಾಗತ|ಒಳಗೆ ಬನ್ನಿ|ತೆರೆದಿದೆ|ನಮಸ್ಕಾರ / ಬೆಳಕು|ನೋಡು|ಕನಸು|ಬೆಳಿಗ್ಗೆ / ಮರ|ಎಲೆ|ನೆರಳು|ಬೇರುಗಳು|ಉಸಿರಾಡು / ಲ್ಯಾವೆಂಡರ್|ಶಾಂತಿ|ಸುಗಂಧ|ಮೌನ / ಗುಲಾಬಿ|ಪ್ರೀತಿ|ದಳ|ಅರಳು|ನಾನು ನಿನ್ನನ್ನು ಪ್ರೀತಿಸುತ್ತೇನೆ / ಹೂವು|ಬಣ್ಣ|ಸಂತೋಷ|ವಸಂತ|ಬಿಸಿಲು / ಆಕಾಶ|ಮೋಡ|ಸೂರ್ಯ|ಭರವಸೆ|ಎಂದೆಂದಿಗೂ`,
  ml: `കല്ല്|പാത|യാത്ര|ചുവട്|വീട് അടുത്താണ് / പായൽ|പുല്ല്|പച്ച|വളരുക|മൃദുവായ / വീട്|ഊഷ്മളത|അഭയം|കുടുംബം|സ്വന്തം / മേൽക്കൂര|മഴ|സുരക്ഷിതം|വിശ്രമം / സ്വാഗതം|അകത്തേക്ക് വരൂ|തുറന്നിരിക്കുന്നു|നമസ്കാരം / വെളിച്ചം|നോക്കൂ|സ്വപ്നം|പ്രഭാതം / മരം|ഇല|തണൽ|വേരുകൾ|ശ്വസിക്കുക / ലാവെൻഡർ|ശാന്തത|സുഗന്ധം|നിശ്ശബ്ദത / റോസാപ്പൂവ്|സ്നേഹം|ഇതൾ|വിരിയുക|ഞാൻ നിന്നെ സ്നേഹിക്കുന്നു / പൂവ്|നിറം|സന്തോഷം|വസന്തം|സൂര്യപ്രകാശം / ആകാശം|മേഘം|സൂര്യൻ|പ്രതീക്ഷ|എന്നേക്കും`,
  mr: `दगड|वाट|प्रवास|पाऊल|घर जवळ आहे / शेवाळ|गवत|हिरवा|वाढणे|मऊ / घर|ऊब|निवारा|कुटुंब|आपलेपणा / छप्पर|पाऊस|सुरक्षित|विश्रांती / स्वागत आहे|आत या|उघडे|नमस्कार / प्रकाश|पाहा|स्वप्न|सकाळ / झाड|पान|सावली|मुळे|श्वास घ्या / लॅव्हेंडर|शांतता|सुगंध|नीरवता / गुलाब|प्रेम|पाकळी|फुलणे|माझं तुझ्यावर प्रेम आहे / फूल|रंग|आनंद|वसंत|सूर्यप्रकाश / आकाश|ढग|सूर्य|आशा|कायमचे`,
  gu: `પથ્થર|રસ્તો|યાત્રા|પગલું|ઘર નજીક છે / શેવાળ|ઘાસ|લીલું|ઉગવું|નરમ / ઘર|હૂંફ|આશરો|પરિવાર|પોતીકું / છાપરું|વરસાદ|સુરક્ષિત|આરામ / સ્વાગત છે|અંદર આવો|ખુલ્લું|નમસ્તે / પ્રકાશ|જુઓ|સપનું|સવાર / વૃક્ષ|પાંદડું|છાંયો|મૂળ|શ્વાસ લો / લવંડર|શાંતિ|સુગંધ|મૌન / ગુલાબ|પ્રેમ|પાંખડી|ખીલવું|હું તને પ્રેમ કરું છું / ફૂલ|રંગ|આનંદ|વસંત|તડકો / આકાશ|વાદળ|સૂર્ય|આશા|હંમેશ માટે`,
  pa: `ਪੱਥਰ|ਰਾਹ|ਸਫ਼ਰ|ਕਦਮ|ਘਰ ਨੇੜੇ ਹੈ / ਕਾਈ|ਘਾਹ|ਹਰਾ|ਵਧਣਾ|ਨਰਮ / ਘਰ|ਨਿੱਘ|ਆਸਰਾ|ਪਰਿਵਾਰ|ਅਪਣੱਤ / ਛੱਤ|ਮੀਂਹ|ਸੁਰੱਖਿਅਤ|ਆਰਾਮ / ਜੀ ਆਇਆਂ ਨੂੰ|ਅੰਦਰ ਆਓ|ਖੁੱਲ੍ਹਾ|ਸਤ ਸ੍ਰੀ ਅਕਾਲ / ਰੌਸ਼ਨੀ|ਦੇਖੋ|ਸੁਪਨਾ|ਸਵੇਰ / ਰੁੱਖ|ਪੱਤਾ|ਛਾਂ|ਜੜ੍ਹਾਂ|ਸਾਹ ਲਓ / ਲੈਵੇਂਡਰ|ਸ਼ਾਂਤੀ|ਖ਼ੁਸ਼ਬੂ|ਚੁੱਪ / ਗੁਲਾਬ|ਪਿਆਰ|ਪੱਤੀ|ਖਿੜਨਾ|ਮੈਂ ਤੈਨੂੰ ਪਿਆਰ ਕਰਦਾ ਹਾਂ / ਫੁੱਲ|ਰੰਗ|ਖ਼ੁਸ਼ੀ|ਬਸੰਤ|ਧੁੱਪ / ਅਸਮਾਨ|ਬੱਦਲ|ਸੂਰਜ|ਉਮੀਦ|ਹਮੇਸ਼ਾ ਲਈ`,
  ur: `پتھر|راستہ|سفر|قدم|گھر قریب ہے / کائی|گھاس|سبز|بڑھنا|نرم / گھر|گرمجوشی|پناہ|خاندان|اپنائیت / چھت|بارش|محفوظ|آرام / خوش آمدید|اندر آئیے|کھلا|آداب / روشنی|دیکھو|خواب|صبح / درخت|پتا|سایہ|جڑیں|سانس لو / لیونڈر|سکون|خوشبو|خاموشی / گلاب|محبت|پنکھڑی|کھلنا|میں تم سے محبت کرتا ہوں / پھول|رنگ|خوشی|بہار|دھوپ / آسمان|بادل|سورج|امید|ہمیشہ کے لیے`,
  ja: `石|小道|旅|一歩|家はもうすぐ / 苔|草|緑|育つ|やわらかい / 我が家|ぬくもり|住処|家族|居場所 / 屋根|雨|安全|休息 / ようこそ|どうぞお入りください|開く|こんにちは / 光|見る|夢|朝 / 木|葉|木陰|根|呼吸 / ラベンダー|穏やか|香り|静けさ / バラ|愛|花びら|咲く|愛してる / 花|色|喜び|春|日差し / 空|雲|太陽|希望|永遠に`,
  zh: `石头|小径|旅程|一步|家就在附近 / 苔藓|草|绿色|生长|柔软 / 家|温暖|庇护|家人|归属 / 屋顶|雨|安全|休息 / 欢迎|请进|打开|你好 / 光|看|梦|早晨 / 树|叶子|树荫|根|呼吸 / 薰衣草|平静|芬芳|宁静 / 玫瑰|爱|花瓣|绽放|我爱你 / 花|颜色|喜悦|春天|阳光 / 天空|云|太阳|希望|永远`,
  ko: `돌|오솔길|여정|걸음|집이 가까워요 / 이끼|풀|초록|자라다|부드러운 / 집|따뜻함|안식처|가족|소속감 / 지붕|비|안전|휴식 / 환영합니다|들어오세요|열림|안녕하세요 / 빛|보다|꿈|아침 / 나무|잎|그늘|뿌리|숨쉬다 / 라벤더|평온|향기|고요 / 장미|사랑|꽃잎|피어나다|사랑해 / 꽃|색깔|기쁨|봄|햇살 / 하늘|구름|해|희망|영원히`,
  th: `หิน|ทางเดิน|การเดินทาง|ก้าว|ใกล้ถึงบ้านแล้ว / ตะไคร่|หญ้า|สีเขียว|เติบโต|นุ่ม / บ้าน|ความอบอุ่น|ที่พักพิง|ครอบครัว|ความเป็นส่วนหนึ่ง / หลังคา|ฝน|ปลอดภัย|พักผ่อน / ยินดีต้อนรับ|เชิญเข้ามา|เปิด|สวัสดี / แสง|มอง|ความฝัน|ตอนเช้า / ต้นไม้|ใบไม้|ร่มเงา|ราก|หายใจ / ลาเวนเดอร์|ความสงบ|กลิ่นหอม|ความเงียบ / กุหลาบ|ความรัก|กลีบดอก|เบ่งบาน|ฉันรักเธอ / ดอกไม้|สีสัน|ความสุข|ฤดูใบไม้ผลิ|แสงแดด / ท้องฟ้า|เมฆ|ดวงอาทิตย์|ความหวัง|ตลอดไป`,
  vi: `đá|lối đi|hành trình|bước|nhà đã gần / rêu|cỏ|xanh lá|lớn lên|mềm mại / nhà|ấm áp|nơi trú ẩn|gia đình|thuộc về / mái nhà|mưa|an toàn|nghỉ ngơi / chào mừng|mời vào|mở|xin chào / ánh sáng|nhìn|giấc mơ|buổi sáng / cây|lá|bóng mát|rễ|hít thở / oải hương|bình yên|hương thơm|tĩnh lặng / hoa hồng|tình yêu|cánh hoa|nở hoa|anh yêu em / hoa|màu sắc|niềm vui|mùa xuân|nắng / bầu trời|mây|mặt trời|hy vọng|mãi mãi`,
  id: `batu|jalan setapak|perjalanan|langkah|rumah sudah dekat / lumut|rumput|hijau|tumbuh|lembut / rumah|kehangatan|tempat berteduh|keluarga|rasa memiliki / atap|hujan|aman|istirahat / selamat datang|silakan masuk|buka|halo / cahaya|lihat|mimpi|pagi / pohon|daun|teduh|akar|bernapas / lavender|tenang|wangi|sunyi / mawar|cinta|kelopak|mekar|aku cinta kamu / bunga|warna|sukacita|musim semi|sinar matahari / langit|awan|matahari|harapan|selamanya`,
  tl: `bato|landas|paglalakbay|hakbang|malapit na ang tahanan / lumot|damo|berde|lumago|malambot / tahanan|init|kanlungan|pamilya|kabilang / bubong|ulan|ligtas|pahinga / maligayang pagdating|tuloy po kayo|bukas|kumusta / liwanag|tingnan|pangarap|umaga / puno|dahon|lilim|ugat|huminga / lavender|kalmado|bango|katahimikan / rosas|pag-ibig|talulot|mamukadkad|mahal kita / bulaklak|kulay|ligaya|tagsibol|sikat ng araw / langit|ulap|araw|pag-asa|magpakailanman`,
  ca: `pedra|camí|viatge|pas|la llar és a prop / molsa|herba|verd|créixer|suau / llar|calidesa|refugi|família|pertànyer / teulada|pluja|segur|descans / benvingut|endavant|obert|hola / llum|mirar|somni|matí / arbre|fulla|ombra|arrels|respirar / espígol|calma|aroma|silenci / rosa|amor|pètal|florir|t'estimo / flor|color|alegria|primavera|llum del sol / cel|núvol|sol|esperança|per sempre`,
  cy: `carreg|llwybr|taith|cam|mae'r cartref yn agos / mwsogl|glaswellt|gwyrdd|tyfu|meddal / cartref|cynhesrwydd|lloches|teulu|perthyn / to|glaw|diogel|gorffwys / croeso|dewch i mewn|ar agor|helo / golau|edrych|breuddwyd|bore / coeden|deilen|cysgod|gwreiddiau|anadlu / lafant|llonyddwch|arogl|tawelwch / rhosyn|cariad|petal|blodeuo|rwy'n dy garu di / blodyn|lliw|llawenydd|gwanwyn|heulwen / awyr|cwmwl|haul|gobaith|am byth`,
  is: `steinn|stígur|ferðalag|skref|heimilið er nærri / mosi|gras|grænn|vaxa|mjúkur / heimili|hlýja|skjól|fjölskylda|að tilheyra / þak|rigning|öruggur|hvíld / velkomin|komdu inn|opið|halló / ljós|horfa|draumur|morgunn / tré|lauf|skuggi|rætur|anda / lofnarblóm|ró|ilmur|kyrrð / rós|ást|krónublað|blómstra|ég elska þig / blóm|litur|gleði|vor|sólskin / himinn|ský|sól|von|að eilífu`,
};

const out = [];
let errors = 0;
for (const [lang, line] of Object.entries(T)) {
  const groups = line.split(' / ');
  if (groups.length !== ELEMENTS.length) {
    console.error(`${lang}: expected ${ELEMENTS.length} groups, got ${groups.length}`);
    errors++;
    continue;
  }
  groups.forEach((g, gi) => {
    const [element, concepts] = ELEMENTS[gi];
    const items = g.split('|').map((s) => s.trim());
    if (items.length !== concepts.length || items.some((s) => !s)) {
      console.error(`${lang}/${element}: expected ${concepts.length} items, got ${items.length}: ${g}`);
      errors++;
      return;
    }
    items.forEach((text, i) => out.push({ element, lang, concept: concepts[i], text }));
  });
}
if (errors) process.exit(1);

mkdirSync(new URL('../src/data/', import.meta.url), { recursive: true });
writeFileSync(new URL('../src/data/words.json', import.meta.url), JSON.stringify(out, null, 0).replace(/},{/g, '},\n{'));
console.log(`wrote ${out.length} entries, ${Object.keys(T).length} languages`);
