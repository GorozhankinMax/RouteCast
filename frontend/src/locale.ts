import { createContext, useContext } from "react";
import { local as date, duration as elapsed, type Risk } from "./model";

export type Language = "en" | "ru";
export const LanguageContext = createContext<Language>("en");
const translations = {
  Origin: "Откуда",
  Destination: "Куда",
  "Enter starting address": "Адрес отправления",
  "Enter destination": "Адрес назначения",
  "Pick origin on map": "Выбрать точку отправления на карте",
  "Pick destination on map": "Выбрать точку назначения на карте",
  "Pick on map": "Выбрать на карте",
  Retry: "Повторить",
  "Plan your trip": "План поездки",
  "Swap addresses": "Поменять адреса местами",
  Departure: "Время выезда",
  "Depart now": "Сейчас",
  Schedule: "Указать время",
  "Local departure": "Местное время выезда",
  "Origin time": "Часовой пояс выезда",
  Unavailable: "Неизвестно",
  "Load weight": "Вес груза",
  "Enter weight": "Введите вес",
  "Checkpoint interval": "Шаг контрольных точек",
  "Analyzing…": "Идёт расчёт…",
  "Analyze routes": "Рассчитать маршруты",
  "Try an example": "Посмотреть пример",
  "Loading map…": "Загрузка карты…",
  "Loading corridor forecast…": "Загрузка прогноза вдоль маршрутов…",
  "Toggle trip panel": "Свернуть или раскрыть панель поездки",
  "Light theme": "Светлая тема",
  "Dark theme": "Тёмная тема",
  "Analyzing routes": "Расчёт маршрутов",
  "Demo data · Not a live forecast": "Демо · Условный прогноз",
  "Exit demo": "Выйти из демо",
  "Results outdated · Analyze again":
    "Данные изменились. Пересчитайте маршруты.",
  "Hide form": "Скрыть форму",
  "Edit trip": "Изменить поездку",
  "Weather by Open-Meteo": "Погода от Open-Meteo",
  "WebGL unavailable. Using the 2D map.":
    "WebGL недоступен. Используется двумерная карта.",
  "Wind flow": "Потоки ветра",
  "Wind direction unavailable": "Направление ветра недоступно",
  "Interpolated forecast": "Прогноз с интерполяцией",
  "Route details": "Подробности маршрута",
  "Satellite imagery": "Спутниковые снимки",
  "Satellite and aerial imagery": "Спутниковые и аэрофотоснимки",
  "Clear route": "Сбросить маршрут",
  "Area forecast": "Карта погоды",
  "Update area": "Обновить область",
  "Close area forecast": "Закрыть карту погоды",
  "Loading area forecast…": "Загружаем прогноз для области…",
  "Area forecast unavailable. Retry later.":
    "Прогноз для области недоступен. Повторите попытку позже.",
  "Choose a larger forecast area.": "Выберите область прогноза побольше.",
  "Weather corridor": "Коридор прогноза",
  "Map sources": "Источники карты",
  Sources: "Источники",
  "Trip map": "Карта маршрутов",
  "WebGL is unavailable. Enable graphics acceleration or try another browser.":
    "WebGL недоступен. Включите аппаратное ускорение или откройте сайт в другом браузере.",
  "Graphics context lost. Waiting for the browser to restore the map.":
    "Потерян графический контекст. Ждём восстановления карты браузером.",
  "Cannot reach the map service. Check your connection.":
    "Нет связи с картографическим сервисом. Проверьте подключение.",
  "The map style could not be loaded.": "Не удалось загрузить стиль карты.",
  "Map initialization failed.": "Не удалось запустить карту.",
  "You can still calculate and compare routes.":
    "Расчёт и сравнение маршрутов по-прежнему доступны.",
  "Map layers": "Слои карты",
  "Zoom in": "Приблизить",
  "Zoom out": "Отдалить",
  "Fit routes": "Показать весь маршрут",
  "Choose origin on map · Cancel": "Укажите точку отправления · Отмена",
  "Choose destination on map · Cancel": "Укажите точку назначения · Отмена",
  Risk: "Риск",
  Wind: "Ветер",
  Rain: "Дождь",
  Snow: "Снег",
  Low: "Низкий",
  Moderate: "Умеренный",
  High: "Высокий",
  Severe: "Критический",
  "No Travel": "Ехать нельзя",
  Unknown: "Нет данных",
  "Close layers": "Закрыть настройки слоёв",
  Checkpoints: "Контрольные точки",
  "Forecast overlay": "Слой прогноза",
  Opacity: "Непрозрачность",
  "Weather forecast": "Прогноз погоды",
  Forecast: "Прогноз",
  "· Off": "· Выкл.",
  Play: "Воспроизвести",
  Pause: "Пауза",
  "Previous hour": "Предыдущий час",
  "Next hour": "Следующий час",
  "Forecast hour": "Час прогноза",
  "Checkpoint details": "Данные контрольной точки",
  Checkpoint: "Точка",
  "Close details": "Закрыть сведения",
  "Route options": "Варианты маршрута",
  Route: "Маршрут",
  Recommended: "Рекомендуем",
  Fastest: "Самый быстрый",
  "Fastest · excluded": "Самый быстрый · исключён",
  Restrictions: "Ограничения",
  "Average risk": "Средний риск",
  "Free-flow duration": "Время без пробок",
  "Est. traffic delay": "Задержка из-за пробок",
  "Traffic model": "С учётом пробок",
  Approximate: "Примерно",
  "Illustrative scenario": "Условный пример",
  "Forecast retrieved": "Прогноз получен",
  "Weather unavailable": "Нет данных о погоде",
  "Planning only. Verify road and truck restrictions.":
    "Только для планирования. Проверьте дорожные ограничения для грузовиков.",
  ETA: "Прибытие",
  "N/A": "Нет данных",
  lb: "фунт.",
  mph: "миль/ч",
  "in/h": "дюйм/ч",
  h: " ч",
  coverage: "покрытия",
  "No matching US address.": "Адрес в США не найден.",
  "Select both addresses from suggestions or the map.":
    "Выберите оба адреса из подсказок или на карте.",
  "Enter the load weight in pounds.": "Укажите вес груза в фунтах.",
  "Choose a local departure time.": "Укажите местное время выезда.",
  "Choose an origin with a time zone.":
    "Выберите точку отправления с известным часовым поясом.",
  "Missing or ambiguous local time. Choose a different time outside the DST transition.":
    "Из-за перевода часов это время пропускается или повторяется. Укажите другое время.",
  "Choose a point in the United States.": "Выберите точку в США.",
  "Choose different endpoints.":
    "Укажите разные точки отправления и назначения.",
  "Choose a departure within the next 13 days.":
    "Выберите время от настоящего момента до 13 дней вперёд.",
  "No usable truck route. Change the endpoints.":
    "Грузовой маршрут не найден. Измените адреса.",
  "Forecast incomplete. Retry or choose an earlier departure.":
    "Прогноз неполный. Повторите расчёт или выберите более ранний выезд.",
  "Routes with provider warnings are excluded.":
    "Маршруты с предупреждениями сервиса исключены из рекомендаций.",
  "Incomplete grid. Gray areas indicate missing values.":
    "Прогноз неполный. Серым отмечены области без данных.",
  "Invalid or expired analysis. Analyze routes again.":
    "Срок действия расчёта истёк. Пересчитайте маршруты.",
  "Corridor weather unavailable. Retry later.":
    "Прогноз вдоль маршрута недоступен. Попробуйте позже.",
  "Provider busy. Retry shortly.":
    "Сервис занят. Повторите попытку чуть позже.",
  "Provider unavailable. Retry shortly.":
    "Сервис недоступен. Повторите попытку позже.",
  "Provider rate limit reached. Retry later.":
    "Лимит запросов исчерпан. Попробуйте позже.",
  "Provider rejected the request. Check API access and inputs.":
    "Сервис отклонил запрос. Проверьте введённые данные и доступ к API.",
  "Malformed provider response.": "Сервис вернул некорректный ответ.",
  "Live routing requires a TomTom key on the server. Try the example.":
    "На сервере нет ключа TomTom. Откройте демопример.",
  "Choose a trip up to 4,000 miles.": "Выберите маршрут длиной до 4 000 миль.",
  "Route geometry too complex.": "Слишком сложная геометрия маршрута.",
  "Result too large. Choose a shorter trip.":
    "Слишком много данных. Выберите более короткий маршрут.",
  "Route too complex. Choose a shorter trip.":
    "Маршрут слишком сложный. Выберите более короткий путь.",
  "Check truck restrictions": "Проверьте ограничения для грузовиков",
  TRAVEL_MODE: "Участок недоступен для грузовиков",
  ROAD_CLOSURE: "Дорога закрыта",
  LOW_EMISSION_ZONE: "Зона ограничения выбросов",
  "Failed to fetch": "Не удалось подключиться к серверу. Проверьте интернет.",
  "Invalid time zone.": "Некорректный часовой пояс.",
  "Check the trip inputs.": "Проверьте параметры поездки.",
  "Enter a finite number.": "Введите конечное число.",
  "Enter a number.": "Введите число.",
  "Analysis failed. Please retry.": "Расчёт не удался. Повторите попытку.",
  "Request too large.": "Слишком большой запрос.",
  "Body too large.": "Слишком большой запрос.",
  "No eligible route. Check restrictions or change departure time.":
    "Нет подходящих маршрутов. Проверьте ограничения или измените время выезда.",
  "Only this route has full coverage and no travel exclusions.":
    "Только для этого маршрута есть полный прогноз и нет запретов на движение.",
  "All factors below moderate thresholds":
    "Все показатели ниже порогов умеренного риска",
  "Weight must be between 0 and 1,000,000 lb.":
    "Вес должен быть от 0 до 1 000 000 фунтов.",
} as const;
const riskNames = {
  low: "Low",
  moderate: "Moderate",
  high: "High",
  severe: "Severe",
  no_travel: "No Travel",
  unknown: "Unknown",
} as const;
export function strings(lang: Language) {
  const ru = lang === "ru";
  const t = (key: keyof typeof translations) => (ru ? translations[key] : key);
  const message = (value: string) => {
    if (!ru || !value) return value;
    if (Object.hasOwn(translations, value))
      return t(value as keyof typeof translations);
    if (value.startsWith("Only ") && value.includes("truck route"))
      return "Доступно грузовых маршрутов: " + value.split(" ")[1];
    if (value.includes("throttled"))
      return "Слишком много запросов. Повторите попытку через минуту.";
    if (value.includes("Ensure this value"))
      return "Значение вне допустимого диапазона.";
    return "Не удалось выполнить запрос. Проверьте данные и повторите попытку.";
  };
  const number = (n: number, digits?: number) =>
    n.toLocaleString(ru ? "ru-RU" : "en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits ?? 6,
    });
  function miles(n: number, digits = 0) {
    const value = number(n, digits);
    if (!ru) return value + " mi";
    const form = new Intl.PluralRules("ru").select(Number(n.toFixed(digits)));
    return (
      value +
      " " +
      (form === "one" ? "миля" : form === "many" ? "миль" : "мили")
    );
  }
  const local = (iso: string, zone?: string | null) =>
    date(iso, zone, ru ? "ru-RU" : "en-US");
  const duration = (seconds: number | null) => {
    if (!ru) return elapsed(seconds);
    if (seconds === null) return t("N/A");
    const m = Math.round(seconds / 60);
    return (m >= 60 ? Math.floor(m / 60) + " ч " : "") + (m % 60) + " мин";
  };
  return {
    ru,
    t,
    message,
    number,
    miles,
    local,
    duration,
    title: (k: Risk) => t(riskNames[k]),
  };
}
const dictionaries = { en: strings("en"), ru: strings("ru") };
export function useLocale() {
  return dictionaries[useContext(LanguageContext)];
}
