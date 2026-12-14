export const locales = ['en', 'et', 'fi'] as const

export type Locale = (typeof locales)[number]

const en = {
  hud: {
    credit: 'Credit',
    win: 'Win',
    bet: 'Bet',
    freeSpins: 'Free spins',
    multiplier: 'Multiplier',
    left: '{count} left',
    auto: 'Auto',
    turbo: 'Turbo',
    spin: 'Spin',
    freeSpin: 'Free spin',
    autoplay: 'Autoplay speed',
    language: 'Language',
  },
  symbols: {
    L1: 'Ice',
    L2: 'Pine',
    L3: 'Icicle',
    L4: 'Cone',
    H1: 'Hare',
    H2: 'Fox',
    H3: 'Owl',
    H4: 'Bear',
    S: 'Aurora',
  },
  scatter: {
    bonus: 'Bonus',
  },
  notice: {
    bonus: 'Bonus',
    startTitle: '{count} free spins',
    startDetail: 'Starts at {multiplier}× and climbs. Press Free spin for each one.',
    start: 'Start',
    moreTitle: '+{count} free spins',
    moreDetail: '{count} left',
    more: 'Continue',
    collectKicker: 'Bonus complete',
    collectTitle: 'Free spins complete',
    collectDetail: 'Win {amount}',
    collect: 'Collect',
  },
  guide: {
    title: 'Game guide',
    close: 'Close',
    sections: 'Guide sections',
    paytable: 'Paytable',
    rules: 'Rules',
    controls: 'Controls',
    paysFor: 'Pays for your current bet of {bet}.',
    aurora:
      'The aurora pays nothing on its own. It awards free spins when enough remain after the tumbles.',
    freeSpinsCount: '{count} free spins',
    clusters: 'Clusters',
    tumbles: 'Tumbles',
    freeSpins: 'Free spins',
    credits: 'Credits',
    clustersBody:
      'The grid is {columns} columns by {rows} rows. {minimum} or more of the same symbol win when they touch by a side. Corners do not connect. Only the largest matching band is paid for each cluster.',
    tumblesBody:
      'Winning symbols disappear. Symbols above them fall down, and new ones drop in from the top. The spin continues until no cluster remains. In the base game every win is paid at 1×.',
    freeSpinsBody:
      'Auroras stay on the grid through the tumbles and are counted when the spin settles. 4 award 20 free spins, 5 award 25, and 6 or more award 30. The same count can award more free spins during the feature. The feature stops at {max} free spins.',
    multiplierBody:
      'The bonus starts at 5×. Each winning tumble adds 1 to the multiplier, and that multiplier carries into the next free spin. A win is the cluster pay times the multiplier.',
    creditsBody:
      'You start with {start} virtual credits. Bets are {bets}. This demo does not use real money, and credits cannot be withdrawn.',
    sample: 'Measured return',
    sampleBody:
      '{rounds} simulated rounds — {seeds} seeds of {perSeed}, at a bet of {bet} — returned {rtp} of the stake on average. Those seeds landed between {low} and {high}. About {hit} of paid spins won anything, and free spins came about once every {bonus} paid spins. The largest win in the sample was {max}× the bet. A short session can sit well above or below the average. This is an automated check of this model, not a report from a gaming lab.',
    odds: 'Symbol odds',
    oddsBody:
      'Each new symbol is drawn from a bag of {total} weights. Each low symbol is {low} of that bag, each animal is {high}, and the aurora is {scatter}.',
    spin: 'Spin',
    bet: 'Bet',
    autoTurbo: 'Auto and Turbo',
    collect: 'Collect',
    spinBody: 'Spin plays one round at the current bet. The bet is taken when the spin starts.',
    betBody:
      '− and + change the bet between paid rounds. The bet stays locked during a spin, autoplay, and free spins.',
    autoBody:
      'Auto waits a moment between spins. Turbo starts the next spin as soon as the last one finishes. Press the active mode again to stop. Both modes also play free spins. Without them, press Free spin for each one.',
    collectBody:
      'When the free spins end, play stops and the total is shown. Collect adds it to your credit and returns to the paid game. Auto and Turbo resume only after you collect.',
  },
}

const et: typeof en = {
  hud: {
    credit: 'Krediit',
    win: 'Võit',
    bet: 'Panus',
    freeSpins: 'Tasuta keerutused',
    multiplier: 'Kordaja',
    left: '{count} jäänud',
    auto: 'Auto',
    turbo: 'Turbo',
    spin: 'Keeruta',
    freeSpin: 'Tasuta keerutus',
    autoplay: 'Automängu kiirus',
    language: 'Keel',
  },
  symbols: {
    L1: 'Jää',
    L2: 'Mänd',
    L3: 'Jääpurikas',
    L4: 'Käbi',
    H1: 'Jänes',
    H2: 'Rebane',
    H3: 'Öökull',
    H4: 'Karu',
    S: 'Virmalised',
  },
  scatter: { bonus: 'Boonus' },
  notice: {
    bonus: 'Boonus',
    startTitle: '{count} tasuta keerutust',
    startDetail: 'Algab {multiplier}× pealt ja kasvab. Iga keerutuse jaoks vajuta Tasuta keerutus.',
    start: 'Alusta',
    moreTitle: '+{count} tasuta keerutust',
    moreDetail: '{count} jäänud',
    more: 'Jätka',
    collectKicker: 'Boonus on läbi',
    collectTitle: 'Tasuta keerutused on läbi',
    collectDetail: 'Võit {amount}',
    collect: 'Võta',
  },
  guide: {
    title: 'Mängujuhend',
    close: 'Sulge',
    sections: 'Juhendi osad',
    paytable: 'Võidutabel',
    rules: 'Reeglid',
    controls: 'Juhtimine',
    paysFor: 'Väljamaksed praeguse panuse {bet} eest.',
    aurora:
      'Virmalised ei maksa ise midagi. Need annavad tasuta keerutusi, kui neid jääb pärast kukkumisi piisavalt alles.',
    freeSpinsCount: '{count} tasuta keerutust',
    clusters: 'Kobarad',
    tumbles: 'Kukkumised',
    freeSpins: 'Tasuta keerutused',
    credits: 'Krediit',
    clustersBody:
      'Väljakul on {columns} veergu ja {rows} rida. Võit on {minimum} või enam sama sümbolit, mis puutuvad küljega. Nurgad ei ühenda. Iga kobara eest makstakse ainult suurim sobiv aste.',
    tumblesBody:
      'Võitnud sümbolid kaovad. Nende peal olnud sümbolid langevad alla ja uued kukuvad ülevalt sisse. Keerutus kestab, kuni kobaraid enam pole. Põhimängus makstakse iga võit 1×.',
    freeSpinsBody:
      'Virmalised jäävad kukkumiste ajal väljakule ja loetakse, kui keerutus peatub. 4 annab 20 tasuta keerutust, 5 annab 25 ja 6 või enam annab 30. Sama arv võib boonuse ajal anda veel tasuta keerutusi. Boonus lõpeb {max} tasuta keerutusel.',
    multiplierBody:
      'Boonus algab 5× pealt. Iga võitev kukkumine lisab kordajale 1 ja see kordaja kandub järgmisse tasuta keerutusse. Võit on kobara väljamakse korda kordaja.',
    creditsBody:
      'Alustad {start} virtuaalse krediidi pealt. Panused on {bets}. See demo ei kasuta pärisraha ja krediiti ei saa välja võtta.',
    sample: 'Mõõdetud tootlus',
    sampleBody:
      '{rounds} simuleeritud vooru — {seeds} seemet, igaüks {perSeed} vooru, panusega {bet} — tagastas keskmiselt {rtp} panusest. Need seemned jäid vahemikku {low} kuni {high}. Umbes {hit} tasulistest keerutustest võitis midagi ja tasuta keerutused tulid umbes iga {bonus} tasulise keerutuse järel. Suurim võit selles valimis oli {max}× panus. Lühike mäng võib jääda keskmisest selgelt kõrgemale või madalamale. See on selle mudeli automaatne kontroll, mitte mängulabori aruanne.',
    odds: 'Sümbolite tõenäosus',
    oddsBody:
      'Iga uus sümbol tõmmatakse kotist, mille kaalude summa on {total}. Iga madal sümbol on sellest kotist {low}, iga loom {high} ja virmalised {scatter}.',
    spin: 'Keerutus',
    bet: 'Panus',
    autoTurbo: 'Auto ja Turbo',
    collect: 'Võta',
    spinBody: 'Keeruta mängib ühe vooru praeguse panusega. Panus võetakse keerutuse alguses.',
    betBody:
      '− ja + muudavad panust tasuliste voorude vahel. Panus on lukus keerutuse, automängu ja tasuta keerutuste ajal.',
    autoBody:
      'Auto ootab keerutuste vahel hetke. Turbo alustab järgmist keerutust kohe, kui eelmine lõpeb. Vajuta aktiivset režiimi uuesti, et peatada. Mõlemad mängivad ka tasuta keerutusi. Ilma nendeta vajuta iga keerutuse jaoks Tasuta keerutus.',
    collectBody:
      'Kui tasuta keerutused lõpevad, mäng peatub ja kogusumma jääb ekraanile. Võta lisab selle krediiti ja viib tagasi tasulisse mängu. Auto ja Turbo jätkavad alles pärast seda, kui sa võtad võidu.',
  },
}

const fi: typeof en = {
  hud: {
    credit: 'Krediitti',
    win: 'Voitto',
    bet: 'Panos',
    freeSpins: 'Ilmaiskierrokset',
    multiplier: 'Kerroin',
    left: '{count} jäljellä',
    auto: 'Auto',
    turbo: 'Turbo',
    spin: 'Pyöräytä',
    freeSpin: 'Ilmaiskierros',
    autoplay: 'Automaattipelin nopeus',
    language: 'Kieli',
  },
  symbols: {
    L1: 'Jää',
    L2: 'Mänty',
    L3: 'Jääpuikko',
    L4: 'Käpy',
    H1: 'Jänis',
    H2: 'Kettu',
    H3: 'Pöllö',
    H4: 'Karhu',
    S: 'Revontuli',
  },
  scatter: { bonus: 'Bonus' },
  notice: {
    bonus: 'Bonus',
    startTitle: '{count} ilmaiskierrosta',
    startDetail: 'Alkaa kertoimesta {multiplier}× ja kasvaa. Paina Ilmaiskierros jokaista kierrosta varten.',
    start: 'Aloita',
    moreTitle: '+{count} ilmaiskierrosta',
    moreDetail: '{count} jäljellä',
    more: 'Jatka',
    collectKicker: 'Bonus päättyi',
    collectTitle: 'Ilmaiskierrokset päättyivät',
    collectDetail: 'Voitto {amount}',
    collect: 'Kerää',
  },
  guide: {
    title: 'Peliopas',
    close: 'Sulje',
    sections: 'Oppaan osiot',
    paytable: 'Voittotaulu',
    rules: 'Säännöt',
    controls: 'Ohjaimet',
    paysFor: 'Voitot nykyisellä panoksella {bet}.',
    aurora:
      'Revontuli ei maksa yksin mitään. Se antaa ilmaiskierroksia, jos niitä jää putoamisen jälkeen tarpeeksi.',
    freeSpinsCount: '{count} ilmaiskierrosta',
    clusters: 'Rykelmät',
    tumbles: 'Putoamiset',
    freeSpins: 'Ilmaiskierrokset',
    credits: 'Krediitti',
    clustersBody:
      'Ruudukko on {columns} saraketta ja {rows} riviä. Voitto syntyy, kun {minimum} tai useampi sama symboli koskettaa toisiaan sivulta. Kulmat eivät yhdistä. Jokaisesta rykelmästä maksetaan vain suurin sopiva taso.',
    tumblesBody:
      'Voittavat symbolit katoavat. Niiden yläpuolella olevat putoavat alas ja uudet tulevat ylhäältä. Kierros jatkuu, kunnes rykelmiä ei enää ole. Peruspelissä jokainen voitto maksetaan 1×.',
    freeSpinsBody:
      'Revontulet pysyvät ruudukossa putoamisten ajan ja lasketaan, kun kierros pysähtyy. 4 antaa 20 ilmaiskierrosta, 5 antaa 25 ja 6 tai useampi antaa 30. Sama määrä voi antaa lisää ilmaiskierroksia ominaisuuden aikana. Ominaisuus päättyy {max} ilmaiskierrokseen.',
    multiplierBody:
      'Bonus alkaa kertoimesta 5×. Jokainen voittava putoaminen lisää kertoimeen 1, ja kerroin siirtyy seuraavaan ilmaiskierrokseen. Voitto on rykelmän voitto kertaa kerroin.',
    creditsBody:
      'Aloitat {start} virtuaalikrediitillä. Panokset ovat {bets}. Tämä demo ei käytä oikeaa rahaa, eikä krediittejä voi nostaa.',
    sample: 'Mitattu palautus',
    sampleBody:
      '{rounds} simuloitua kierrosta — {seeds} siementä, kukin {perSeed} kierrosta, panoksella {bet} — palautti keskimäärin {rtp} panoksesta. Siemenet osuivat välille {low}–{high}. Noin {hit} maksullisista kierroksista voitti jotain, ja ilmaiskierrokset tulivat noin joka {bonus}. maksullisella kierroksella. Suurin voitto otoksessa oli {max}× panos. Lyhyt peli voi jäädä selvästi keskiarvon ylä- tai alapuolelle. Tämä on tämän mallin automaattinen tarkistus, ei pelilaboratorion raportti.',
    odds: 'Symbolien todennäköisyys',
    oddsBody:
      'Jokainen uusi symboli nostetaan pussista, jonka painojen summa on {total}. Jokainen matala symboli on siitä {low}, jokainen eläin {high} ja revontuli {scatter}.',
    spin: 'Kierros',
    bet: 'Panos',
    autoTurbo: 'Auto ja Turbo',
    collect: 'Kerää',
    spinBody: 'Pyöräytä pelaa yhden kierroksen nykyisellä panoksella. Panos veloitetaan kierroksen alussa.',
    betBody:
      '− ja + vaihtavat panosta maksullisten kierrosten välillä. Panos on lukittu kierroksen, automaattipelin ja ilmaiskierrosten aikana.',
    autoBody:
      'Auto odottaa hetken kierrosten välillä. Turbo aloittaa seuraavan kierroksen heti, kun edellinen päättyy. Paina käytössä olevaa tilaa uudelleen pysäyttääksesi. Molemmat pelaavat myös ilmaiskierrokset. Ilman niitä paina Ilmaiskierros jokaista kierrosta varten.',
    collectBody:
      'Kun ilmaiskierrokset päättyvät, peli pysähtyy ja kokonaisvoitto näytetään. Kerää lisää sen krediittiin ja palaa maksulliseen peliin. Auto ja Turbo jatkavat vasta, kun keräät voiton.',
  },
}

export const messages = { en, et, fi }
