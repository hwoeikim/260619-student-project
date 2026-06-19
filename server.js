const express = require("express");
const mysql = require("mysql2/promise");
require("dotenv").config();

const app = express();
const port = Number(process.env.PORT || 3000);

app.use(function (request, response, next) {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (request.method === "OPTIONS") {
    response.sendStatus(204);
    return;
  }

  next();
});

app.use(express.json());

app.use(function (error, request, response, next) {
  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    response.status(400).json({
      message: "JSON 형식이 올바르지 않습니다.",
    });
    return;
  }

  next(error);
});

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

function isIntegerId(value) {
  const id = Number(value);
  return Number.isInteger(id) ? id : null;
}

function readStudentBody(body) {
  const source = body || {};
  const name = typeof source.name === "string" ? source.name.trim() : "";
  const score = source.score;

  if (
    name.length < 1 ||
    name.length > 50 ||
    !Number.isInteger(score) ||
    score < 0 ||
    score > 100
  ) {
    return null;
  }

  return {
    name: name,
    score: score,
  };
}

async function findStudentById(id) {
  const [rows] = await pool.query(
    `SELECT 
      s.id, 
      s.name, 
      s.score, 
      s.classroom_id, 
      c.name AS classroom_name 
     FROM students s
     LEFT JOIN classrooms c ON s.classroom_id = c.id
     WHERE s.id = ?`,
    [id]
  );

  return rows[0];
}

function sendTodo(response, apiName) {
  response.status(501).json({
    message: `${apiName} API를 구현해야 합니다.`,
  });
}

app.get("/health", function (request, response) {
  response.json({
    status: "ok",
  });
});

app.get("/students/search", async function (request, response, next) {
  try {
    const minScoreQuery = request.query.minScore;
    const maxScoreQuery = request.query.maxScore;

    if (typeof minScoreQuery !== "string" ||
      minScoreQuery.trim() === "" ||
      typeof maxScoreQuery !== "string" ||
      maxScoreQuery.trim() === "") {
      response.status(400).json({
        message: "입력값은 숫자여야 합니다.",
      });
      return;
    }

    const minScore = Number(minScoreQuery);
    const maxScore = Number(maxScoreQuery);

    if (!Number.isFinite(minScore) || !Number.isFinite(maxScore)) {
      response.status(400).json({
        message: "입력값은 숫자여야 합니다.",
      });
      return;
    }

    if (minScore > maxScore) {
      response.status(400).json({
        message: "minScore는 maxScore보다 작거나 같아야 합니다.",
      });
      return;
    }

    const [rows] = await pool.query(
    `SELECT
      s.id,
      s.name,
      s.score,
      s.classroom_id,
      c.name AS classroom_name
      FROM students s
      LEFT JOIN classrooms c ON s.classroom_id = c.id
      WHERE s.score >= ? AND s.score <=?
      ORDER BY s.score DESC, s.id ASC`,
    [minScore, maxScore]
  );

  response.json(rows);

  } catch (error) {
    next(error);
  }
});

app.get("/students", async function (request, response, next) {
  try {
    const [rows] = await pool.query(
      `SELECT 
        s.id, 
        s.name, 
        s.score, 
        s.classroom_id, 
        c.name AS classroom_name 
       FROM students s
       LEFT JOIN classrooms c ON s.classroom_id = c.id
       ORDER BY s.id ASC`
    );

    response.json(rows);
  } catch (error) {
    next(error);
  }
});

app.get("/classrooms", async function (request, response) {
  try {
    const [rows] = await pool.query(
      "SELECT id, name FROM classrooms ORDER BY id ASC"
    );

    response.json(rows);
  } catch (error) {
    sendServerError(error, response);
  }
});

app.post("/students", async function (request, response, next) {
  try {

    const studentData = readStudentBody(request.body);

    if(studentData === null) {
      response.status(400).json({
        message: "name은 1자 이상 50자 이하이고, score는 0부터 100 사이의 정수여야 합니다.",
      });
      return;
    }

    const body = request.body || {};
    const name = body.name;
    const score = body.score;

    const [result] = await pool.query(
      "INSERT INTO students (name, score) VALUES (?, ?)",
      [name.trim(), Number(score)]);

      
    const newStudent = await findStudentById(result.insertId);

    response.status(201).json(newStudent);

  } catch (error) {
    next(error);
  }
});

app.get("/students/:id", async function (request, response, next) {
  try {
     const id = Number(request.params.id);
     if (!Number.isInteger(id)) {
      response.status(400).json({
        message: "id는 정수여야 합니다. (소수점 사용 불가)",
      });
      return;
    }

    const student = await findStudentById(id);

    if (student === undefined) {
      response.status(404).json({
        message: "학생을 찾을 수 없습니다.",
      });
       return;
    }

    response.json(student)
  } catch (error) {
    next(error);
  }
});


app.patch("/students/:id", async function (request, response, next) {
  try {
    const id = Number(request.params.id)

    if (!Number.isInteger(id)) {
      response.status(400).json({
        message: "id는 정수여야 합니다. (소수점 사용 불가)"
      });
      return;
    }

    const currentStudent = await findStudentById(id)
    
    if (currentStudent === undefined) {
      response.status(404).json({
        message: "학생을 찾을 수 없습니다.",
      });
      return;
    }

    const body = request.body || {};
    const name = body.name;
    const score = body.score;
    const hasName = name !== undefined;
    const hasScore = score !== undefined;

    if (!hasName && !hasScore) {
      response.status(400).json({
        message: "수정할 name 혹은 score를 입력해야 합니다.",
      });
      return;
    }


    const updatedName = hasName ? name.trim() : currentStudent.name;
    const updatedScore = hasScore ? Number(score) : currentStudent.score;


    if (updatedScore < 0 || updatedScore > 100 || !Number.isInteger(updatedScore) || updatedName.length < 1 || updatedName.length > 50) {
      response.status(400).json({
        message: "name은 1자 이상 50자 이하이고, score는 0부터 100 사이의 정수여야 합니다.",
      });
      return;
    }


    await pool.query(
      "UPDATE students SET name = ?, score = ? WHERE id = ?",
      [updatedName, updatedScore, id]
    );

    const updatedStudent = await findStudentById(id);
    
    response.json(updatedStudent);
  } catch (error) {
    next(error);
  }
});

app.patch("/students/:id/classroom", async function (request, response, next) {
  try {
    const id = Number(request.params.id);
    const body = request.body || {};
    const classroomId = body.classroomId

    if (!Number.isInteger(id)) {
      response.status(400).json({
        message: "id는 정수여야 합니다. (소수점 사용 불가)"
      });
      return;
    }
  

      if (classroomId !== null) {
        const numclassroomId = Number(classroomId);
        if (!Number.isInteger(numclassroomId)) {
          response.status(400).json({
              message: "classroom id는 정수이거나 null이어야 합니다."
          });
          return;
        }
      }
    

    const currentStudent = await findStudentById(id)

    if (currentStudent === undefined) {
      response.status(404).json({
        message: "학생을 찾을 수 없습니다.",
      });
      return;
    }

    let updateClassroom = null;

    if (classroomId !== null) {
      const [classrooms] = await pool.query(
        "SELECT id, name FROM classrooms WHERE id = ?",
        [Number(classroomId)]
      );
      
      const currentClassroom = classrooms[0];
      if (currentClassroom === undefined) {
        response.status(404).json({
          message: "존재하지 않는 강의실입니다."
        });
        return;
      }
      
      updateClassroom = Number(classroomId);
    }

      await pool.query(
      `UPDATE students
       SET classroom_id = ?
       WHERE id = ?`,
      [updateClassroom, id]
    );


    const updatedStudent = await findStudentById(id);
    response.json(updatedStudent); 


  } catch (error) {
    next(error);
  }
});



app.delete("/students/:id", async function (request, response, next) {
  try {
    const id = Number(request.params.id)

    if(!Number.isInteger(id)) {
      response.status(400).json({
        message: "id는 정수여야 합니다. (소수점 사용 불가)"
      });
      return;
    }

    const student = await findStudentById(id)
    
    if (student === undefined) {
      response.status(404).json({
        message: "학생을 찾을 수 없습니다.",
      });
      return;
    }

    await pool.query("DELETE FROM students WHERE id = ?", [id]);

    response.json({
      message: "학생을 삭제했습니다.",
      student: student,
    });
  } catch (error) {
    next(error);
  }
});

app.use(function (request, response) {
  response.status(404).json({
    message: "요청한 API를 찾을 수 없습니다.",
  });
});

app.use(function (error, request, response, next) {
  console.error(error);
  response.status(500).json({
    message: "서버 오류가 발생했습니다.",
  });
});

app.listen(port, function () {
  console.log(`API 서버가 http://localhost:${port} 에서 실행 중입니다.`);
});