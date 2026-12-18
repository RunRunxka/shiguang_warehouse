// 长江师范学院 · 强智学期理论课表 · RunRunxka
(async function () {
    const bridge = window.shiguangBridgePromise;
    class ImportError extends Error {}
    const invalid = "课表格式异常，未导入。请确认使用学期理论课表的详细视图。";

    function parseTime(text, maxWeek) {
        const match = /^(\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*)\(([单双]?)周\)\[(\d{1,2})(?:-(\d{1,2}))?节\]$/.exec(text);
        if (!match) throw new ImportError(invalid);
        const startSection = Number(match[3]);
        const endSection = Number(match[4] || match[3]);
        if (!startSection || !endSection || endSection < startSection) throw new ImportError(invalid);
        const weeks = new Set();
        for (const part of match[1].split(",")) {
            const [first, last = first] = part.split("-").map(Number);
            if (!first || first > last || last > maxWeek) throw new ImportError(invalid);
            let found = false;
            for (let w = first; w <= last; w++) {
                if (match[2] && w % 2 !== (match[2] === "单" ? 1 : 0)) continue;
                weeks.add(w);
                found = true;
            }
            if (!found) throw new ImportError(invalid);
        }
        return { startSection, endSection, weeks: [...weeks].sort((a, b) => a - b) };
    }

    // 同一格可有多门课。按分隔线切开，避免跨课拼接教师、地点或周次。
    function parseBlock(block, day, maxWeek) {
        const parts = [[]];
        for (const node of block.childNodes) {
            const value = node.textContent.trim();
            if (node.nodeName === "BR" || node.nodeType === 8) continue;
            if (node.nodeType === 3 && /^-{3,}$/.test(value)) parts.push([]);
            else if (node.nodeType === 3 && !value) continue;
            else parts[parts.length - 1].push(node);
        }
        return parts.map(nodes => {
            const fields = nodes.splice(-3);
            if (!nodes.length || nodes.some(n => n.nodeType !== 3) ||
                !["老师", "周次(节次)", "教室"].every((title, i) =>
                    fields[i]?.nodeName === "FONT" && fields[i].title === title)) throw new ImportError(invalid);
            const name = nodes.map(n => n.textContent.trim()).join(" ");
            const [teacher, time, position] = fields.map(n => n.textContent.trim());
            return { name, teacher, position, day, ...parseTime(time, maxWeek) };
        });
    }

    function readPage() {
        const frames = Array.from(document.querySelectorAll("iframe,frame")).filter(f => f.getClientRects().length);
        const docs = [document, ...frames.map(f => f.contentDocument)];
        const pages = docs.filter(d => d && d.location.origin === "https://jwxt.yznu.edu.cn" &&
            d.location.pathname === "/jsxsd/xskb/xskb_list.do" && d.readyState === "complete");
        if (pages.length !== 1) throw new ImportError("请打开「我的课表」，等待学期理论课表加载完成再导入。");
        const doc = pages[0];
        const term = doc.querySelector('select[name="xnxq01id"]')?.selectedOptions[0]?.textContent.trim();
        const week = doc.querySelector('select[name="zc"]');
        if (!term || !week || week.selectedIndex !== 0 || !week.selectedOptions[0].textContent.includes("全部"))
            throw new ImportError("请先选择学年学期，将周次设为「全部」。");
        const table = doc.querySelector("#kbtable");
        const header = table?.rows[0]?.cells;
        if (header?.length !== 8 || [..."一二三四五六日"].some((s, i) =>
            header[i + 1].textContent.trim() !== "星期" + s)) throw new ImportError(invalid);
        const courses = new Map();
        for (const row of Array.from(table.rows).slice(1)) {
            if (row.cells.length === 2 && !row.querySelector(".kbcontent")) continue;
            if (row.cells.length !== 8) throw new ImportError(invalid);
            for (let day = 1; day <= 7; day++) {
                const blocks = row.cells[day].querySelectorAll(".kbcontent");
                if (!blocks.length) throw new ImportError(invalid);
                for (const block of blocks) {
                    if (!block.textContent.trim()) continue;
                    for (const course of parseBlock(block, day, week.options.length - 1)) {
                        courses.set(JSON.stringify(course), course);
                    }
                }
            }
        }
        if (!courses.size) throw new ImportError("当前学期没有课程，未导入。");
        return { term, courses: [...courses.values()] };
    }

    try {
        const { term, courses } = readPage();
        const choice = await bridge.showSingleSelection("确认导入 " + term,
            JSON.stringify(["导入 " + courses.length + " 条排课（保留现有作息）", "取消导入"]), -1);
        if (choice !== 0 && choice !== "0") return;
        if (JSON.stringify(readPage()) !== JSON.stringify({ term, courses })) throw new ImportError("课表已变化，请重新导入。");
        const saved = await bridge.saveImportedCourses(JSON.stringify(courses));
        if (saved !== true) throw new ImportError("课程保存失败。");
        await window.shiguangBridge.notifyTaskCompletion();
    } catch (error) {
        await bridge.showAlert("未完成导入", error instanceof ImportError ? error.message : "读取或保存课表失败，请重新检查页面及导入环境。", "确定");
    }
})();
