// P03 report projection: developer claims are not independent acceptance.
export function stopReport(input, redact){
 const p=input.project??{}, r=input.report??{};
 const clean=v=>typeof v==="string"&&v.trim()?redact(v):"Не подтверждено";
 const terminal=["FINISHED","ERROR","STOPPED","IDLE"].includes(p.execution);
 const current=r.state==="REPORTED"&&typeof r.testedCommit==="string"&&/^[a-f0-9]{40}$/i.test(r.testedCommit);
 const progress=current&&Number.isInteger(r.percent)&&r.percent>=0&&r.percent<=100?r.percent:null;
 const previous=Number.isInteger(input.previousPercent)&&input.previousPercent>=0&&input.previousPercent<=100?input.previousPercent:null;
 const issues=Array.isArray(r.issues)?r.issues.map(x=>clean(typeof x==="string"?x:JSON.stringify(x))):[];
 const next=!terminal?"Проверить фактическое состояние; не повторять запуск":p.execution==="ERROR"?"Диагностика ошибки":progress===null?"Получить доказательства текущей версии":issues.length?"Проверить открытые замечания":"Независимая приёмка";
 return {taskId:p.id??null,repository:clean(p.repository),branch:clean(p.branch),execution:clean(p.execution),sandbox:clean(p.sandbox),terminal,reason:clean(input.reason),stage:clean(r.stage),head:clean(r.head),testedCommit:clean(r.testedCommit),summary:clean(r.summary),raw:clean(r.lastDeveloperMessage?.text),progress,delta:progress!==null&&previous!==null&&input.samePlan===true?progress-previous:null,issues,tests:current?{pass:r.pass??null,fail:r.fail??null,total:r.total??null}:null,next,independentlyVerified:false,delivery:clean(input.delivery)};
}
export function renderStopReport(r){
 return ["Отчёт разработчика",r.repository+" / "+r.branch,...(r.observedAt?["Остановка: "+r.observedAt,"Сбор отчёта: "+r.retrievedAt,r.reportScope]:[]),"Среда: "+r.taskId,"Состояние: "+r.execution+" / "+r.sandbox,"Причина: "+r.reason,"Этап: "+r.stage,"Версия: "+r.testedCommit,"Результат: "+r.summary,"Тесты: "+(r.tests?JSON.stringify(r.tests):"Не подтверждены"),"Прогресс: "+(r.progress===null?"Не подтверждён":r.progress+"% (отчёт разработчика)"),"Изменение: "+(r.delta===null?"Не подтверждено":r.delta+" п.п."),"Замечания: "+(r.issues.join("; ")||"Нет подтверждённых сведений"),"Доставка: "+r.delivery,"Следующее действие: "+r.next,"Независимая приёмка: не подтверждена","Ответ разработчика:",...(r.answerScope?[r.answerScope]:[]),r.raw].join("\n");
}
