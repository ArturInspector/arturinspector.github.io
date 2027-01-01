// Язык игры: русский по умолчанию, английский на стартовом экране, в настройках или ?lang=en.
// Код пишет строки по-русски, а t() переводит их на выходе, перед показом. Названия без перевода идут латиницей.
const KEY = 'bishkek_lang_v1';
const q = new URLSearchParams(location.search).get('lang');
let saved = null;
try { saved = localStorage.getItem(KEY); } catch { /* ignore */ }
export const LANG = [q, saved].find((x) => x === 'ru' || x === 'en') || 'ru';
export function setLang(l) {
  try { localStorage.setItem(KEY, l); } catch { /* ignore */ }
  const u = new URL(location.href);
  u.searchParams.delete('new');
  if (u.searchParams.has('lang')) u.searchParams.set('lang', l);
  location.replace(u);
}

// имена в en/script.txt -> русские id, на которых держатся лица и логика
export const SPEAKERS = { Beka: 'Бека', Taalay: 'Таалай', Mom: 'Апа', Zhanna: 'Жанна', Nurik: 'Нурик', Cashier: 'Кассир' };

const D = {
  'Нет': 'No',
  // драка, вор, скорая и пожарная, калпаки, еда, трюки
  'Нокаут': 'Knockout', 'Купить': 'Buy', 'Вор пойман': 'Thief caught', 'Откачали': 'Brought back', 'Потушили': 'Put out', 'Народный герой': "People's hero", 'Боком': 'Sideways', 'Впритирку': 'Close shave', 'Удар': 'Punch',
  'Держи вора!': 'Stop the thief!', 'Он вырвал сумку': 'He snatched a bag', 'Догони вора': 'Catch the thief', 'Подбери сумку': 'Pick up the bag', 'Верни сумку': 'Return the bag', 'Верни сумку. Или не возвращай': 'Return the bag. Or do not', 'Вор ушёл дворами': 'The thief got away through the yards', 'Сумку унесла собака': 'A dog took the bag',
  'Золотой калпак': 'Golden kalpak', 'Все калпаки твои': 'All the kalpaks are yours', 'из': 'of', 'купить': 'buy', 'Не хватает денег': 'Not enough money', 'Здоровье': 'Health',
  'персики': 'peaches', 'абрикосы': 'apricots', 'арбуз': 'a watermelon', 'стакан максыма': 'a cup of maksym', 'стакан чалапа': 'a cup of chalap', 'жарму': 'a cup of zharma', 'самсу': 'a samsa', 'лепёшку': 'a flatbread', 'кофе': 'a coffee', 'сникерс': 'a Snickers', 'мороженое': 'an ice cream', 'пирожок': 'a pirozhok', 'семечки': 'sunflower seeds', 'курут': 'kurut', 'варёную кукурузу': 'boiled corn',
  'или левая кнопка мыши — удар,': 'or left click to throw a punch,', 'или правая кнопка мыши — блок,': 'or right click to cover up,', 'с клавишей направления — уклон от удара': 'with a direction key to slip a punch', 'у лотка — купить еду': 'by a stall to buy food',
  // угон, огонь, розыск, мастерская, такси, карта
  'сесть в': 'get into the', 'угнать': 'steal the', 'маршрутку': 'marshrutka', 'Маршрутка': 'Marshrutka',
  'Машина сменила хозяина': 'The car has a new owner', 'Нашёл бесхозную': 'Found one with no owner', 'Нашёл бесхозный': 'Found one with no owner', 'Машина горит! Выпрыгивай': 'The car is on fire! Jump out',
  'Отлетел красиво': 'A beautiful flight', 'Прилёг от взрыва': 'Blown off his feet', 'Бабах': 'Kaboom', 'ПОТРАЧЕНО': 'WASTED', 'ЗАДЕРЖАН': 'BUSTED',
  'Республиканская больница': 'Republican Hospital', 'Спец поликлиника': 'Special Clinic', 'Бест клиник': 'Best Clinic', '6-я горбольница': 'City Hospital No. 6', 'Онкология': 'Oncology Centre',
  'Кайтару посту': 'Police post', 'ГУГССО МВД': 'Guard Service HQ', 'Первомайский РУВД': 'Pervomaysky police station', 'Чистая работа': 'Clean work',
  'Автосервис «Олимпия»': 'Olympia car service', 'Автосервис KYB': 'KYB car service', 'Автосервис': 'Car service', 'Шиномонтаж': 'Tyre shop', 'Шиномонтажная мастерская': 'Tyre workshop',
  'Мастер: «Перекрасить? Вопросов не задаю»': 'Mechanic: "Respray? I ask no questions"', 'Мастер: «Целая. Цвет сменим?»': 'Mechanic: "Not a scratch. New colour?"', 'Мастер: «Э, кто тебе права дал?»': 'Mechanic: "Hey, who gave you a licence?"',
  'Ремонт и новый цвет: 500 сом': 'Repair and a new colour: 500 som', 'Делай': 'Do it', 'Не надо': 'No need', 'Мастер: «В долг только родственникам»': 'Mechanic: "Credit is for relatives only"',
  'Сержант всё видел. Красил зря': 'The sergeant saw it all. Wasted paint', 'Машину не узнать. Розыск снят': 'Nobody would know the car. The search is off', 'Как новая. Цвет': 'Good as new. Colour',
  'Выйти на маршрут': 'Drive a bus', 'Смена на автобусе закончена': 'The bus shift is over', 'Нужен автобус. Он стоит в гараже последним': 'You need the bus. It is the last one in the garage', 'Маршрут': 'Route', 'Веди автобус по остановкам': 'Take the bus from stop to stop',
  'Автобус ждёт водителя': 'The bus waits for its driver', 'Пассажиры держатся за поручни': 'The passengers hold on to the rails', 'Остановка': 'Bus stop', 'в салоне': 'aboard', 'Посадка': 'Boarding', 'вышло': 'off', 'вошло': 'on', 'Двери! Люди не успели войти': 'The doors! People could not get on',
  'по расписанию и без тряски': 'on time and smooth', 'опоздал': 'late', 'Остановка вовремя': 'A stop on time', 'Точно по расписанию': 'Right on schedule',
  'Камера: сзади': 'Camera: behind', 'Камера: издалека': 'Camera: far behind', 'Камера: с капота': 'Camera: bonnet', 'Камера: из кабины': 'Camera: driver\'s seat', 'Вид': 'View', 'Блок': 'Guard',
  'Геймпад: RT газ, LT тормоз, A ручник, Y сесть и выйти, B камера': 'Gamepad: RT gas, LT brake, A handbrake, Y get in and out, B camera', 'Шипы! Колесо пробито': 'Spikes! A tyre is gone', 'Впереди шипы': 'Spikes ahead',
  '— камера: сзади, издалека, с капота, из кабины, кино': "camera: behind, far behind, bonnet, driver's seat, film", '— держать за рулём: взгляд назад': 'held at the wheel to look back', 'Камера: кино': 'Camera: film', 'Назад': 'Back', 'Геймпад: левый стик руль, RT газ, LT тормоз, A ручник, Y сесть и выйти, B камера': 'Gamepad: the left stick steers, RT gas, LT brake, A handbrake, Y in and out, B camera',
  'Таксовать': 'Drive a taxi', 'Закончить смену': 'End the shift', 'Смена в такси закончена': 'The taxi shift is over', 'Сначала закончи заказ': 'Finish the order first', 'Сначала сядь в машину. В любую': 'Get into a car first. Any car',
  'Ты в такси. Ищем клиента': 'You drive a taxi. Looking for a passenger', 'Клиент': 'Passenger', 'Клиент ждёт у дороги': 'The passenger waits at the kerb', 'Домой': 'Home', 'Клиент передумал. Лёжа': 'The passenger changed his mind. Lying down',
  'Клиент уехал на маршрутке': 'The passenger took a marshrutka', 'Клиент ждёт': 'The passenger waits', 'Клиент ждёт в машине': 'The passenger waits in the car', 'Клиент ушёл пешком. Без оплаты': 'The passenger walked off. No pay',
  'сом': 'som', 'чаевые за аккуратность': 'a tip for a smooth ride', 'Таксист от бога': 'Born to drive a taxi', 'Довёз человека': 'Got him there', 'Метка': 'Mark', 'Карта': 'Map', 'Больница': 'Hospital', 'Милиция': 'Police',
  'Нажми на улицу, и навигатор поведёт туда': 'Click a street and the navigator will lead you there', 'Метку можно ставить, когда нет заказа': 'Marks work when there is no order', 'Мопед': 'Moped',
  // гонки
  'Гонка с друзьями': "Race your friends", 'Кинешь ссылку, и друзья в твоей комнате. До шести человек. Как тебя подписать?': "Send the link and your friends are in your room. Up to six drivers. What is your name?", 'Тебя ждут в комнате. Как тебя подписать?': "They are waiting for you in the room. What is your name?", 'Имя': "Name", 'Создать комнату': "Create a room", 'Войти': "Join", 'Не сейчас': "Not now", 'Подключаемся…': "Connecting\u2026", 'Отмена': "Cancel", 'Ещё раз': "Again", 'начинает': "host", 'в следующей': "next race", 'едет': "driving", 'не доехал': "did not finish", 'Ссылка на комнату': "Room link", 'Ждём остальных': "Waiting for the others", 'Гонка уже идёт. Ты стартуешь в следующей': "The race is on. You start in the next one", 'начинает гонку': "starts the race", 'Старт': "Start", 'Проехать одному': "Drive alone", 'Карточка в сторис': "Story card", 'Позвать друга': "Invite a friend", 'Выйти': "Leave", 'Выйти из гонки': "Leave the race", 'Ссылка скопирована': "Link copied", 'Скопируй ссылку сверху': "Copy the link above", 'Гоняем по Бишкеку. Заходи в мою комнату': "Racing through Bishkek. Join my room", 'Гонщик': "Driver", 'Финиш': "Finish", 'Погнали!': "Go!", 'Связь пропала, возвращаемся в комнату': "Connection lost, going back to the room", 'В комнате уже шесть человек': "There are already six drivers in this room", 'Комната закрылась: долго никого не было': "The room closed: nobody did anything for a while", 'Сервер гонок не отвечает. Город работает и без него': "The race server does not answer. The city works without it", 'Ты съехал с трассы. T — вернуться': "You left the track. T to go back", 'В гонке из машины не выходят': "No getting out during a race", 'Бишкек, Чуй. Обгонишь?': "Bishkek, Chuy Avenue. Can you beat it?",
  // старт
  'Жаднекс Еда': 'Greedex Eats', 'Ж': 'G', 'Загружаем квартал…': 'Loading the city…', 'Начать смену': 'Start shift', 'Продолжить смену': 'Continue shift',
  'Просто покататься': 'Just drive around', 'Начать заново': 'Start over', 'Точно? Весь прогресс сгорит': 'Sure? All progress will be lost',
  'Ты въехал в Лексус Беки и должен ему': "You crashed into Beka's Lexus and owe him", '. Развози еду и верни долг.': '. Deliver food and pay it back.',
  'Загружаем город…': 'Loading the city…', 'Загружаем текстуры…': 'Loading textures…', 'Развозить еду': "Deliver food", 'Первый заказ в двух шагах от тебя': "The first order is two steps away", 'Продолжить с того же места': "Carry on from where you stopped", 'Гонка': "Race", 'Круг по центру против четверых': "A lap of the centre against four", 'Просто кататься': "Just ride", 'Камри и весь город, без заданий': 'A Camry and the whole city, no jobs', 'Круг по центру: ЦУМ, Ала-Тоо и обратно, 2,8 км': "A lap of the centre: TsUM, Ala-Too and back, 2.8 km", 'Против ботов': "Against bots", 'С друзьями': "With friends", 'Ты': "You", 'Покажи город': "Show me the city", 'Хватит показывать': "Stop the tour", 'Ты съехал с трассы. Пауза → «Застрял, на дорогу»': "You left the track. Pause, then \"Stuck, back to the road\"", 'W A S D — ехать. Tab — места, гонка и работа': "W A S D to drive. Tab for places, races and work", 'Води левым пальцем. Плов ждёт в жёлтом круге': "Move with your left thumb. The plov is in the yellow circle", 'Плов у тебя. Подойди к мопеду и нажми «Сесть»': "You have the plov. Go to the moped and tap \"Get on\"", 'Вези плов по зелёной линии': "Take the plov along the green line", 'W — идти, мышь — смотреть. Плов ждёт в жёлтом круге': "W to walk, mouse to look. The plov is in the yellow circle", 'Плов у тебя. Подойди к мопеду и нажми F': "You have the plov. Go to the moped and press F", 'W — газ · S — тормоз. Вези плов по зелёной линии': "W is gas, S is brake. Take the plov along the green line",
  'Поехали кататься': 'Go for a ride', 'Tab — места и работа': 'Tab for places and work', 'Места': 'Places', 'Кликни — включатся звук и мышь. Tab — места и работа': 'Click for sound and mouse look. Tab for places and work', 'Видеокарта перегрузилась. Едем дальше с того же места, картинка чуть легче': 'The graphics card was reset. Same place, slightly lighter picture', 'Работа': 'Work', 'Работа курьером': 'Courier job',
  'Ты въехал в Лексус и должен хозяину 120 000 сом. Развози еду и верни долг.': 'You crashed into a Lexus and owe its owner 120 000 som. Deliver food and pay it back.',
  'Навигатор': 'Navigator', 'Говорит': 'Talks', 'Молчит': 'Silent',
  'Начать работу': 'Start work', 'Продолжить работу': 'Continue work', 'Бросить работу': 'Stop work',
  'ехать': 'drive', 'сесть, слезть': 'get on, get off', 'телефон': 'phone', 'Поверни телефон': 'Turn your phone',
  'Загружаем данные проспекта Чуй (OSM)…': 'Loading Chuy Avenue…', 'Строим город выше Чуя: Политех, вокзал, микрорайоны…': 'Building the upper city…',
  'Запускаем светофоры, велосипед, Camry и трафик…': 'Switching on the traffic…', 'Готово!': 'Ready!', 'Готовим шейдеры…': 'Preparing shaders…', 'Ала-Арча': 'Ala-Archa', 'Загружаем PBR-текстуры и карты…': 'Loading textures…',
  'Строим дороги, тротуары и арыки…': 'Building roads…', 'Загружаем ориентиры и кинотеатр «Ала-Тоо»…': 'Loading landmarks…', 'Строим фасады с интерьерами…': 'Building houses…',
  'Сажаем карагачи, тополя и ели…': 'Planting trees…', 'Расставляем фонари, остановки и вывески…': 'Placing street lights and signs…',
  'Ставим припаркованные машины и горы Ала-Тоо…': 'Parking cars, raising mountains…',
  'Вокзал': 'Railway station', 'Политех': 'Polytech', 'Вефа': 'Vefa', '12-й микрорайон': 'Microdistrict 12', '7-й микрорайон': 'Microdistrict 7',
  // игра
  'Долг': 'Debt', 'км/ч': 'km/h', 'Катаемся': 'Free ride', 'Звонок': 'Call', 'Ждём заказ': 'Waiting for an order', 'Ждём заказ…': 'Waiting for an order…', 'Забери': 'Pick up', 'Отвези': 'Deliver to',
  'Свободен': 'Free', 'Заказ придёт сам': 'It will come by itself', 'Хрупкое': 'Fragile', 'Горячее (+30%)': 'Hot (+30%)', 'Лифт сломан': 'Lift is broken',
  'Нажми «Сесть»': 'Tap "Get on"', 'F — сесть на мопед': 'F to get on the moped', 'F — сесть в машину': 'F to get in the car', 'центр Бишкека': 'Bishkek centre', 'Бишкек': 'Bishkek',
  'Довёз': 'Delivered', 'СКУТЕР': 'MOPED', 'Уят болду': 'Uyat!', 'Не успел. Заказ сгорел.': 'Shame! Too late, the order is gone.', 'Апа забрала телефон': 'Shame! Mom took your phone',
  'Апа звонит': 'Mom is calling', 'Сбросить': 'Decline', 'Ответить': 'Answer', 'Сбросишь ещё раз, и она заберёт телефон.': "Decline once more and she'll take your phone.",
  'Апа вернула телефон. Больше так не делай.': "Mom gave the phone back. Don't do that again.", 'Телефон у апы. Жди.': 'Mom has your phone. Wait.',
  'Клиент заплатил': 'Customer paid', 'Комиссия': 'Our fee', 'Тебе': 'You get', 'За грустное лицо': 'For a sad face', 'За хорошую погоду': 'For good weather', 'За то, что дышал на еду': 'For breathing on food',
  'За лишний поворот': 'For an extra turn', 'За слово «здрасьте»': 'For saying "hi"', 'За тень на дороге': 'For your shadow',
  // подсказки
  'Води левым пальцем: вверх — газ, вбок — руль': 'Use your left thumb: up to go, sideways to steer', 'Езжай по линии на дороге': 'Follow the line on the road', 'Еда у тебя. Вези к зелёной точке': 'You have the food. Go to the green marker',
  'Заказ и чаты — в телефоне': 'Your order and chats are in the phone', 'Подойди к машине и нажми «Сесть»': 'Walk to the car and tap "Get on"', 'Води левым пальцем, тормоз справа': 'Left thumb to drive, brake is on the right',
  'W — газ · S — тормоз · A и D — руль': 'W to go · S to brake · A and D to steer', 'Tab — твой телефон': 'Tab opens your phone', 'Подойди к машине и нажми F': 'Walk to the car and press F', 'W — газ · S — тормоз · Space — ручник · F — выйти': 'W to go · S to brake · Space for handbrake · F to get out',
  'Поехали': "Let's go", 'Поехали. H — сигнал': "Let's go. H to honk", 'Застрял? T — вернуться на дорогу': 'Stuck? Press T to get back on the road',
  // кнопки
  'Сигнал': 'Honk', 'Слезть': 'Get off', 'Сесть': 'Get on', 'Тормоз': 'Brake', 'Бег': 'Run', 'Дальше': 'Skip', 'Телефон': 'Phone',
  // телефон
  'Заказ': 'Order', 'Чаты': 'Chats', 'Ещё': 'More', 'Ты должен Беке': 'You owe Beka', 'В кошельке': 'In your wallet', 'Сейчас отдать': 'Pay now', 'Пролог': 'Prologue', 'мопед': 'moped', 'мопед курьера': 'courier moped',
  'Сухо': 'Dry', 'Дождь': 'Rain', 'Снег': 'Snow', 'день': 'day', 'вечер': 'evening', 'Закрыть телефон': 'Close phone', 'Пока никто не писал. Наслаждайся.': 'Nobody wrote yet. Enjoy it.',
  // угар, милиция, дичь
  'Угар': "Mayhem",
  'Полёт с пловом': "Plov in flight",
  'Отмучился': "Gone to a better place",
  'Страйк': "Strike",
  'Прохожий прилёг': "Passer-by takes a nap",
  'Забор': "Fence",
  'Клумба': "Flower bed",
  'Лавка': "Bench",
  'Урна': "Bin",
  'Фруктовый прилавок': "Fruit stall",
  'Бочка «Шоро»': "Shoro barrel",
  'Тандыр с самсой': "Samsa oven",
  'Терминал': "Payment terminal",
  'Ларёк': "Kiosk",
  'Кофейня на колёсах': "Coffee cart",
  'Меню': "Menu board",
  'Стул': "Chair",
  'Чужой самокат': "Someone's scooter",
  'Фонарный столб': "Lamp post",
  'Ушёл от милиции': "Lost the police",
  'Розыск': "Wanted",
  'Сержант': "Sergeant",
  'Сержант: «Ну что, гонщик?»': "Sergeant: \"Well, racer?\"",
  'Штраф 1000 сом. Или есть другой вариант.': "A 1000 som fine. Or there is another way.",
  'Штраф 1000 сом. Денег у тебя меньше.': "A 1000 som fine. You don't have that much.",
  'Угостить пловом': "Offer plov",
  'Платить': "Pay",
  'Сержант ест. Ты свободен': "The sergeant is eating. You are free",
  'Денег нет. Сержант забрал сдачу из кармана': "No money. The sergeant took the change from your pocket",
  'Дядя Болот': "Uncle Bolot",
  'Баран': "Ram",
  'Жених': "Groom",
  'Баран на мопеде': "Ram on a moped",
  'Кольцо для кортежа': "Ring for the wedding",
  'Дичь': "Crazy jobs",
  'Баран дяди Болота': "Uncle Bolot's ram",
  'На той': "To the party",
  'Баран на борту': "Ram on board",
  'Баран сбежал': "The ram ran away",
  'Подъезжай к барану': "Ride up to the ram",
  'Нервы барана': "The ram's nerves",
  'Баран ушёл в горы. Он заслужил': "The ram left for the mountains. He earned it",
  'Баран доставлен': "Ram delivered",
  'Свадебный кортеж': "Wedding cars",
  'Держись рядом, передаём кольцо': "Stay close, passing the ring",
  'Кольцо доехало': "The ring made it",
  'Кортеж уехал без кольца': "The wedding left without the ring",
  'Звонит дядя Болот': "Uncle Bolot is calling",
  'Звонит жених': "The groom is calling",
  'Отвези барана на той. 1500 сом. Баран живой.': "Take a ram to a party. 1500 som. The ram is alive.",
  'Кольцо у тебя, кортеж уже едет! 2000 сом.': "You have the ring and the cars are leaving! 2000 som.",
  'Везу': "On my way",
  'Догоню': "I'll catch up",
  'Братишка, барана на той отвезти надо. Он смирный. Почти.': "Brother, a ram needs a ride to the party. He is calm. Almost.",
  'Братан, я кольцо у тебя в сумке забыл! Догони, мы уже едем!': "Brother, I left the ring in your bag! Catch up, we're already driving!",
  'Поднимайся…': "Getting up…",
  // пауза и радио
  'Пауза': 'Pause', 'Продолжить': 'Continue', 'Застрял, на дорогу': 'Stuck, back to the road', 'Подсказки по клавишам': 'Controls', 'На главный экран': 'Quit to title',
  'Точно? Текущий заказ пропадёт': 'Sure? The current order will be lost', 'Предыдущая песня': 'Previous song', 'Следующая песня': 'Next song', 'Громкость радио': 'Radio volume',
  'Бишкек FM': 'Bishkek FM', 'Ночной фонк': 'Night Phonk', 'Волна': 'The Wave', 'Радио выключено': 'Radio off',
  // настройки
  // гараж и дорогие машины у тротуара
  'Гараж': 'Garage', 'Гиперкары': 'Hypercars', 'Porsche и Audi': 'Porsche and Audi', 'Япония': 'Japan', 'Америка': 'America', 'Другие': 'Others', 'машина': 'car', 'раздел': 'section', 'взять': 'take', 'закрыть': 'close',
  'л.с.': 'hp', 'км/ч': 'km/h', 'задний привод': 'rear-wheel drive', 'передний привод': 'front-wheel drive', 'полный привод': 'all-wheel drive', 'Стоит в городе': 'Parked in the city', 'Рядом стоит': 'Parked nearby:', 'Спорткар': 'Sports car', 'Сейчас': 'Now', '— гараж: все машины по маркам': 'garage: every car by make',
  'Настройки': 'Settings', 'Закрыть': 'Close', 'Город': 'City', 'Сезон': 'Season', 'Погода': 'Weather', 'Время': 'Time', 'Лето': 'Summer', 'Осень': 'Autumn', 'Зима': 'Winter', 'Ясно': 'Clear', 'Снегопад': 'Snowfall', 'Смог': 'Smog',
  'День': 'Day', 'Вечер': 'Evening', 'Закат': 'Sunset', 'Звук': 'Sound', 'Игра': 'Game', 'Радио': 'Radio', 'Мат': 'Swearing', 'Как есть': 'As is', 'Запикать': 'Bleep', 'Управление и картинка': 'Controls and picture', 'Графика': 'Graphics', 'Чётко': 'Sharp', 'Красиво': 'Pretty', 'Быстро': 'Fast',
  'Кадры в секунду': 'Frames per second', 'Видно': 'Shown', 'Скрыты': 'Hidden', 'Камера': 'Camera', 'Мышь': 'Mouse', 'Герой': 'Hero', 'Облик': 'Look', 'Машина': 'Car', 'В гонке у всех одна машина': 'Everybody races the same car', 'Машина не загрузилась': 'The car did not load', 'Мотоцикл не загрузился': 'The motorcycle did not load', 'Мотоцикл': 'Motorcycle', 'Цвет машины': 'Car colour', 'Цвет мотоцикла': 'Motorcycle colour', 'Мопед курьера': 'Courier moped',
  'Серебро': 'Silver', 'Белый': 'White', 'Чёрный': 'Black', 'Графит': 'Graphite', 'Красный': 'Red', 'Тёмно-синий': 'Dark blue', 'Вишнёвый': 'Cherry', 'Зелёный': 'Green', 'Бежевый': 'Beige', 'Синий': 'Blue', 'Жёлтый': 'Yellow', 'Оранжевый': 'Orange', 'Фиолетовый': 'Purple', 'Лайм': 'Lime', 'Бронза': 'Bronze', 'Хаки': 'Khaki', 'Голубой': 'Sky blue', 'Курьер': 'Courier', 'Спорт': 'Sport', 'Фланель': 'Flannel', 'Худи': 'Hoodie', 'Девушка': 'Girl', 'Язык': 'Language', 'Русский': 'Русский',
  'строка': 'row', 'изменить': 'change', 'закрыть': 'close', 'Фары включены': 'Headlights on', 'Фары выключены': 'Headlights off', 'Радио на паузе': 'Radio paused', 'Радио пусто': 'No radio', 'Мат: включён': 'Swearing: on', 'Мат: запикан': 'Swearing: bleeped',
  'Камера: игрок': 'Camera: player', '0 — назад': '0 to go back', 'Спавн (Нурик': 'Start (Nurik', 'велик': 'bike', 'Проспект Чуй (восток)': 'Chuy Avenue (east)', 'Кыргызтелеком': 'Kyrgyztelecom', 'Куранты': 'Clock Tower', 'Площадь Ала-Тоо': 'Ala-Too Square', 'Кинотеатр «Ала-Тоо»': 'Ala-Too Cinema', 'ЦУМ «Айчурек»': 'TSUM',
  // люди
  'Бека Бакирович': 'Beka Bakirovich', 'Бека': 'Beka', 'Таалай (брат)': 'Taalay (brother)', 'Таалай': 'Taalay', 'Апа': 'Mom', 'Жаднекс Еда · Жанна': 'Greedex Eats · Zhanna', 'Жанна': 'Zhanna', 'Нурик': 'Nurik', 'Кассир': 'Cashier', 'ТриГИС': 'TriGIS',
  'Раб-стажёр': 'Trainee serf', 'Раб 3-го класса': 'Serf, 3rd class', 'Раб 2-го класса': 'Serf, 2nd class', 'Раб 1-го класса': 'Serf, 1st class', 'Старший раб': 'Senior serf', 'Раб месяца': 'Serf of the month', 'Раб-легенда': 'Legendary serf', 'Раб, освобождённый от выходных навсегда': 'Serf freed from days off forever',
  'Первый день': 'First day', 'На мопеде по Чуй': 'Down Chuy on a moped', 'Ласточка': 'The Swallow', 'Не трясти': 'Do not shake', 'Свой Фит': 'A Fit of my own', 'Белый дом': 'The White House', 'Комфорт+': 'Comfort+', 'Свободная езда': 'Free ride', 'Свободная смена': 'Open shift',
  'Нексия «Ласточка»': 'Nexia "Swallow"', 'Хонда Фит «Самурай»': 'Honda Fit "Samurai"', 'Камри «Комфорт+»': 'Camry "Comfort+"', 'направо': 'right', 'налево': 'left', 'Улица без названия, как и всё хорошее': 'A street with no name, like all good things',
  // еда
  '2 самсы и чай': '2 samsas and tea', 'лагман': 'lagman', 'шаурма и айран': 'shawarma and ayran', 'плов на двоих': 'plov for two', 'манты, 10 шт': '10 manty', 'пицца': 'pizza', 'бешбармак': 'beshbarmak', 'чучвара': 'chuchvara', 'куурдак': 'kuurdak', 'ганфан': 'ganfan', 'шорпо': 'shorpo', 'боорсоки к чаю': 'boorsoks for tea', 'гамбургер и кола': 'burger and cola', 'суши «Филадельфия»': 'Philadelphia sushi',
  'плов для Беки': 'plov for Beka', 'манты, 100 шт': '100 manty', 'посылка (шевелится)': 'a parcel (it moves)', 'трёхъярусный торт': 'a three-tier cake', 'шаурма «с секретом»': 'shawarma "with the secret"', 'ужин для Беки': 'dinner for Beka',
  // места
  'Шаурма без названия': 'Nameless Shawarma', 'Кафешка без вывески': 'Cafe With No Sign', 'Ресторан «Той-Той»': 'Toy-Toy Restaurant', 'Бар «Последний»': 'The Last Bar', 'Ночник «24/7»': 'Night Shop 24/7', 'Магазин «Береке»': 'Bereke Shop', 'Кура Фрайд Чуй': 'Chuy Fried Chicken', 'Домино-Шмомино': 'Domino-Shmomino', 'Кофе Лайк-Шмайк': 'Coffee Like-Shmike', 'Глобус-Шмобус': 'Globus-Shmobus', 'Пицца Нью-Йорк-Кочкор': 'New York-Kochkor Pizza',
  'Ала Тоо кинотеатр': 'Ala-Too Cinema', 'Ала-Тоо': 'Ala-Too', 'Бегемот': 'Hippo', 'Изюм': 'Raisin', 'Империя пиццы': 'Pizza Empire', 'Ожак Кебаб': 'Ocak Kebab', 'Пловная': 'Plov House', 'Просто кофейня': 'Just a Coffee Shop', 'Просто столовая': 'Just a Canteen', 'Советская столовая': 'Soviet Canteen',
  'Акыйкатчы Кыргызской Республики': 'Ombudsman Office', 'ГУМ "Чынар"': 'GUM Chynar', 'Дом итальянской мебели': 'Italian Furniture House', 'Дом художника': "Artists' House", 'Жогорку Кеңеш': 'Parliament', 'Илбирс Киевская': 'Ilbirs Kievskaya', 'Информационное агентство КАБАР': 'Kabar News Agency', 'Министерство Культуры, Информации и Туризма': 'Ministry of Culture', 'Республиканская библиотека имени Баялинова': 'Bayalinov Library', 'Спец Поликлиника': 'Special Clinic', 'Улуттук тарыхый музейи': 'History Museum', 'ЦУМ 2': 'TSUM 2', 'ЦУМ «Айчүрөк»': 'TSUM', 'ЦУМ': 'TSUM', 'Чуй проспект': 'Chuy Ave', 'школа № 24': 'School 24',
  // помощь
  'Управление': 'Controls', '/ стрелки — идти / ехать,': '/ arrows to walk or drive,', '— спринт': 'to sprint', '— прыжок / ручной тормоз': 'to jump / handbrake', '— обзор,': 'to look,', '— дистанция камеры': 'for camera distance', 'Колесо': 'Wheel',
  '— сесть / слезть, угнать машину': 'to get on / off, or to steal a car', '— звонок (велосипед) / клаксон (Camry)': 'to honk', '— радио пуск/пауза,': 'radio on / pause,', '— трек,': 'track,', '— громкость': 'volume',
  '— обзор сцен (вокзал, Политех, микрорайоны, спавн, Чуй, Куранты, Ала-Тоо, кинотеатр, ЦУМ),': 'city views,', '— к игроку': 'back to the player', '— настройки: сезон, погода, время, звук, графика, мышь, облик': 'settings',
  '— фары. Быстро:': 'headlights. Quick keys:', '— время,': 'time,', '— сезон,': 'season,', '— дождь / снегопад,': 'rain / snow,', '— смог': 'smog', '— карта города,': 'city map,', '— телефон (': 'phone (', 'вкладки)': 'tabs)', '— пропустить реплику,': 'to skip a line,', '— закрыть окно': 'to close a window', '— графика,': 'graphics,', '— мат,': 'swearing,', '— FPS/GPU монитор': 'FPS / GPU monitor',
};
const CYR = /[А-Яа-яЁёӨөҮүҢң«]/;
const P = [
  [/^Прыжок: (\d+) м$/, (m) => `Jump: ${m[1]} m`], [/^Новый рекорд: (\d+) м$/, (m) => `New record: ${m[1]} m`], [/^Сумка осталась у тебя\. Внутри (\d+) сом$/, (m) => `You kept the bag. ${m[1]} som inside`],
  [/^(\d)-е место$/, (m) => `${m[1]}${['st', 'nd', 'rd'][m[1] - 1] || 'th'} place`],
  [/^Штраф (\d+) сом\. Или есть другой вариант\.$/, (m) => `A ${m[1]} som fine. Or there is another way.`], [/^Штраф (\d+) сом\. Денег у тебя меньше\.$/, (m) => `A ${m[1]} som fine. You don't have that much.`],
  [/^(.+): заштопали\. Минус (\d+) сом$/, (m) => `${t(m[1])}: stitched up. Minus ${m[2]} som`], [/^(.+): заштопали в долг$/, (m) => `${t(m[1])}: stitched up on credit`],
  [/^(.+)\. (?:Штраф (\d+) сом|Денег не нашли)(, машину вернули хозяину)?$/, (m) => `${t(m[1])}. ${m[2] ? `Fine ${m[2]} som` : 'No money found'}${m[3] ? ', the car went back to its owner' : ''}`],
  [/^Лови барана: (\d+) м$/, (m) => `Catch the ram: ${m[1]} m`], [/^Догони джип с кольцами: (\d+) с$/, (m) => `Catch the jeep with the rings: ${m[1]} s`], [/^Штраф: минус (\d+) сом$/, (m) => `Fine: minus ${m[1]} som`], [/^\+(\d+) сом$/, (m) => `+${m[1]} som`],
  [/^([+\d\s−-]+) сом$/, (m) => `${m[1]} som`], [/^(\d+) м$/, (m) => `${m[1]} m`], [/^(\d+) с$/, (m) => `${m[1]} s`], [/^([\d.]+) из 5$/, (m) => `${m[1]} out of 5`],
  [/^(.+), звонок$/, (m) => `${t(m[1])}, call`], [/^(.+), голосовое$/, (m) => `${t(m[1])}, voice message`], [/^Enter — дальше$/, () => 'Enter to skip'],
  [/^Апа кинула (\d+) сом на обед$/, (m) => `Mom sent you ${m[1]} som for lunch`], [/^Пропущенных(?: от апы)?: (\d) из (\d)$/, (m) => `Missed calls from Mom: ${m[1]} of ${m[2]}`],
  [/^(\d+) доставок$/, (m) => `${m[1]} deliveries`], [/^подъезд, (\d+) эт\. дом$/, (m) => `${m[1]}-floor block`],
  [/^Глава (\d+)$/, (m) => `Chapter ${m[1]}`], [/^(Пролог|Глава \d+)\. (.+)$/, (m) => `${t(m[1])}. ${t(m[2])}`],
  [/^Повышение! Теперь вы «(.+)»\. .+$/, (m) => `Promotion! You are now "${t(m[1])}". Same pay, more pride.`],
  [/^Радио громкость: (.+)$/, (m) => `Radio volume: ${m[1]}`], [/^Обзор: (.+)$/, (m) => `View: ${t(m[1])}`], [/^Ошибка запуска: (.+)$/, (m) => `Could not start: ${m[1]}`],
  [/^(Время|Погода|Сезон|Графика|Радио): (.+)$/, (m) => `${t(m[1])}: ${t(m[2])}`], [/^♪ (.+)$/, (m) => `♪ ${t(m[1])}`], [/^«(.+)»$/, (m) => `"${t(m[1])}"`],
];
const TL = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', ө: 'o', ү: 'u', ң: 'ng' };
const KIND = [[/(?:^|\s)(улица|көчөсү|ул\.)(?=\s|$)/i, ' St'], [/(?:^|\s)(бульвар|бульвары)(?=\s|$)/i, ' Blvd'], [/(?:^|\s)(проспект|проспекти|проспектиси)(?=\s|$)/i, ' Ave'], [/(?:^|\s)(переулок)(?=\s|$)/i, ' Lane'], [/^(школа)(?=\s|$)/i, ' School'], [/^(магазин)(?=\s|$)/i, ' Shop'], [/^(кафе)(?=\s|$)/i, ' Cafe']];
export const misses = new Set();   // строки, ушедшие в транслит: видно в проверке

function name(s) {
  misses.add(s);
  let tail = '';
  for (const [re, en] of KIND) if (re.test(s)) { s = s.replace(re, ' ').trim(); tail = en; break; }
  const out = s.replace(/[А-Яа-яЁёӨөҮүҢң]/g, (c) => {
    const l = TL[c.toLowerCase()] ?? c;
    return c === c.toLowerCase() ? l : l.charAt(0).toUpperCase() + l.slice(1);
  });
  return out.replace(/[«»]/g, '"').replace(/\s+/g, ' ') + tail;
}
const memo = new Map();
export function t(s) {
  if (LANG === 'ru' || typeof s !== 'string' || !CYR.test(s)) return s;
  const hit = memo.get(s);
  if (hit !== undefined) return hit;
  let r = D[s];
  if (r === undefined) { const c = s.charAt(0).toUpperCase() + s.slice(1); if (D[c]) r = D[c].toLowerCase(); }
  if (r === undefined && s.includes(' · ')) r = s.split(' · ').map(t).join(' · ');
  if (r === undefined) for (const [re, f] of P) { const m = s.match(re); if (m) { r = f(m); break; } }
  if (r === undefined) r = name(s);
  if (memo.size > 1500) memo.clear();
  memo.set(s, r);
  return r;
}

// Разметка в index.html английская (чтобы не мигала при загрузке); для русского возвращаем оригинал
export function localizePage(root = document.body) {
  document.documentElement.lang = LANG;
  const back = LANG === 'ru' ? Object.fromEntries(Object.entries(D).map(([ru, en]) => [en, ru])) : null;
  const f = (s) => { const k = s.trim(); if (!k) return s; const r = back ? back[k] ?? k.replace(/^(.+) som$/, '$1 сом') : t(k); return s.replace(k, r); };
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) if (!/SCRIPT|STYLE|KBD/.test(n.parentElement.tagName)) n.data = f(n.data);
  for (const e of root.querySelectorAll('[aria-label],[title]')) for (const a of ['aria-label', 'title']) if (e.hasAttribute(a)) e.setAttribute(a, f(e.getAttribute(a)));
  document.title = t('Бишкек');
}
