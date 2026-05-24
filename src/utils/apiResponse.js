"use strict";

class ApiResponse {
  static success(res, data, statusCode = 200, meta = undefined) {
    const body = {
      success: true,
      data,
      requestId: res.locals?.requestId,
      timestamp: new Date().toISOString(),
    };
    if (meta !== undefined) body.meta = meta;
    return res.status(statusCode).json(body);
  }

  static error(res, message, statusCode = 500, code = "INTERNAL_ERROR", details = undefined) {
    const body = {
      success: false,
      error: { code, message, ...(details && { details }) },
      requestId: res.locals?.requestId,
      timestamp: new Date().toISOString(),
    };
    return res.status(statusCode).json(body);
  }

  static paginated(res, items, total, page, limit) {
    return ApiResponse.success(res, items, 200, {
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNext: page * limit < total,
        hasPrev: page > 1,
      },
    });
  }
}

module.exports = ApiResponse;